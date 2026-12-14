import re
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import urlsplit, urlunsplit
from xml.etree.ElementTree import Element

from defusedxml.ElementTree import fromstring

NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
# A sitemap index may point to further indexes; stop before a cycle or a runaway chain.
MAX_INDEX_DEPTH = 3

Fetch = Callable[[str], Awaitable[bytes]]


@dataclass(frozen=True)
class SitemapEntry:
    url: str
    article_id: str
    lastmod: datetime | None


@dataclass(frozen=True)
class ParsedSitemap:
    child_sitemaps: list[str]
    urls: list[tuple[str, str | None]]


def parse_sitemap(xml: bytes) -> ParsedSitemap:
    root = fromstring(xml)
    if root.tag == f"{NS}sitemapindex":
        return ParsedSitemap(
            child_sitemaps=[
                loc for item in root.iter(f"{NS}sitemap") if (loc := _text(item, "loc"))
            ],
            urls=[],
        )
    if root.tag == f"{NS}urlset":
        return ParsedSitemap(
            child_sitemaps=[],
            urls=[
                (loc, _text(item, "lastmod"))
                for item in root.iter(f"{NS}url")
                if (loc := _text(item, "loc"))
            ],
        )
    raise ValueError(f"not a sitemap: root element {root.tag}")


async def iter_articles(
    fetch: Fetch, sitemap_url: str, article_path_pattern: str
) -> AsyncIterator[SitemapEntry]:
    """Yield valid, deduplicated article entries from a sitemap or sitemap index."""
    pattern = re.compile(article_path_pattern)
    host = urlsplit(sitemap_url).netloc
    seen: set[str] = set()
    async for raw_url, raw_lastmod in _walk(fetch, sitemap_url, depth=0):
        url = _normalise(raw_url)
        if url is None or url in seen:
            continue
        parts = urlsplit(url)
        match = pattern.match(parts.path)
        if parts.netloc != host or match is None:
            continue
        seen.add(url)
        yield SitemapEntry(url=url, article_id=match.group(1), lastmod=_parse_lastmod(raw_lastmod))


async def _walk(fetch: Fetch, url: str, depth: int) -> AsyncIterator[tuple[str, str | None]]:
    parsed = parse_sitemap(await fetch(url))
    for entry in parsed.urls:
        yield entry
    if depth + 1 >= MAX_INDEX_DEPTH:
        return
    for child in parsed.child_sitemaps:
        async for entry in _walk(fetch, child, depth + 1):
            yield entry


def _normalise(url: str) -> str | None:
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.netloc:
        return None
    return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path, parts.query, ""))


def _parse_lastmod(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.strip())
    except ValueError:
        return None


def _text(element: Element, child: str) -> str | None:
    node = element.find(f"{NS}{child}")
    if node is None or node.text is None:
        return None
    return node.text.strip() or None
