from datetime import UTC, datetime

import pytest

from knowledge.ingest.sitemap import SitemapEntry, iter_articles
from tests.ingest_support import SITE, article_url, urlset

PATTERN = r"^/support/solutions/articles/(\d+)(?:-[^/]*)?$"
INDEX = f"""<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>{SITE}/sitemap-1.xml</loc></sitemap>
  <sitemap><loc>{SITE}/sitemap-2.xml</loc></sitemap>
</sitemapindex>"""


async def collect(pages: dict[str, str], start: str) -> list[SitemapEntry]:
    async def fetch(url: str) -> bytes:
        return pages[url].encode()

    return [entry async for entry in iter_articles(fetch, start, PATTERN)]


async def test_sitemap_index_is_followed_into_child_sitemaps() -> None:
    pages = {
        f"{SITE}/index.xml": INDEX,
        f"{SITE}/sitemap-1.xml": urlset((article_url("1"), "2026-01-02T03:04:05+00:00")),
        f"{SITE}/sitemap-2.xml": urlset((article_url("2"), "2026-02-01")),
    }

    entries = await collect(pages, f"{SITE}/index.xml")

    assert [e.article_id for e in entries] == ["1", "2"]
    assert entries[0].lastmod == datetime(2026, 1, 2, 3, 4, 5, tzinfo=UTC)
    assert entries[1].lastmod == datetime(2026, 2, 1)


async def test_keeps_only_valid_deduplicated_article_urls_on_the_same_host() -> None:
    pages = {
        f"{SITE}/sitemap.xml": urlset(
            (article_url("1"), "2026-01-01"),
            (f"  {article_url('1')}#top ", "2026-01-01"),
            (f"{SITE}/support/solutions/folders/99", None),
            (f"{SITE}/support/home", None),
            ("https://elsewhere.example/support/solutions/articles/7-x", None),
            ("ftp://help.example.com/support/solutions/articles/8-x", None),
            ("not a url", None),
            (article_url("3"), "yesterday"),
        )
    }

    entries = await collect(pages, f"{SITE}/sitemap.xml")

    assert [(e.article_id, e.lastmod is None) for e in entries] == [("1", False), ("3", True)]


async def test_rejects_documents_that_are_not_sitemaps() -> None:
    with pytest.raises(ValueError, match="not a sitemap"):
        await collect({f"{SITE}/s.xml": "<html></html>"}, f"{SITE}/s.xml")
