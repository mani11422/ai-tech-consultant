import time
from dataclasses import dataclass
from enum import StrEnum
from urllib.parse import urlsplit, urlunsplit

import httpx

from knowledge.errors import SourceUnavailable
from knowledge.ingest.articles import ArticleStore
from knowledge.ingest.crawler import Crawler, CrawlStats, Fetcher, FetchFailed, RequestPacer
from knowledge.ingest.database import open_database
from knowledge.ingest.manifest import DiffSummary, Manifest
from knowledge.ingest.robots import RobotsPolicy
from knowledge.ingest.sitemap import SitemapEntry, iter_articles
from knowledge.settings import Settings


class Mode(StrEnum):
    LIMIT = "limit"
    FULL = "full"
    RESUME = "resume"


@dataclass(frozen=True)
class RunReport:
    mode: Mode
    sitemap: DiffSummary | None
    crawl: CrawlStats
    pending_after: int
    articles_total: int
    seconds: float

    def line(self) -> str:
        sitemap = (
            f"sitemap={self.sitemap.total} new={self.sitemap.new} changed={self.sitemap.changed}"
            f" unchanged={self.sitemap.unchanged} retry={self.sitemap.failed}"
            f" removed={self.sitemap.removed}"
            if self.sitemap
            else "sitemap=skipped"
        )
        return (
            f"ingest mode={self.mode} {sitemap} | fetched={self.crawl.fetched}"
            f" stored={self.crawl.stored} same_content={self.crawl.same_content}"
            f" failed={self.crawl.failed} pending={self.pending_after}"
            f" articles={self.articles_total} duration={self.seconds:.1f}s"
        )


async def run_ingest(
    settings: Settings,
    mode: Mode,
    limit: int | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> RunReport:
    started = time.monotonic()
    conn = open_database(settings.ingest_db_path)
    manifest = Manifest(conn)
    articles = ArticleStore(conn)
    async with httpx.AsyncClient(
        headers={"User-Agent": settings.crawl_user_agent},
        timeout=settings.crawl_timeout_seconds,
        follow_redirects=True,
        transport=transport,
    ) as client:
        bootstrap = Fetcher(client, settings, RequestPacer(settings.crawl_delay_seconds))
        robots = await _load_robots(bootstrap, settings)

        diff = None
        if mode is not Mode.RESUME:
            diff = manifest.apply_sitemap(await _read_sitemap(bootstrap, settings, robots))

        pacer = RequestPacer(max(settings.crawl_delay_seconds, robots.crawl_delay_seconds or 0))
        fetcher = Fetcher(client, settings, pacer)
        pages = manifest.pending(limit if mode is Mode.LIMIT else None)
        stats = await Crawler(fetcher, settings, robots, manifest, articles).run(pages)

    report = RunReport(
        mode=mode,
        sitemap=diff,
        crawl=stats,
        pending_after=manifest.pending_count(),
        articles_total=articles.count(),
        seconds=time.monotonic() - started,
    )
    conn.close()
    return report


async def _load_robots(fetcher: Fetcher, settings: Settings) -> RobotsPolicy:
    parts = urlsplit(settings.sitemap_url)
    robots_url = urlunsplit((parts.scheme, parts.netloc, "/robots.txt", "", ""))
    try:
        fetched = await fetcher.get(robots_url)
    except FetchFailed as exc:
        # No robots.txt means no restrictions (RFC 9309); anything else means we cannot be sure.
        if exc.reason in ("http 404", "http 410"):
            return RobotsPolicy.allow_all()
        raise SourceUnavailable(f"robots.txt unavailable: {exc.reason}") from exc
    return RobotsPolicy.parse(fetched.text, settings.crawl_user_agent)


async def _read_sitemap(
    fetcher: Fetcher, settings: Settings, robots: RobotsPolicy
) -> list[SitemapEntry]:
    async def fetch(url: str) -> bytes:
        if not robots.allows(url):
            raise SourceUnavailable(f"sitemap {url} is disallowed by robots.txt")
        try:
            return (await fetcher.get(url)).body
        except FetchFailed as exc:
            raise SourceUnavailable(f"sitemap {url} unavailable: {exc.reason}") from exc

    return [
        entry
        async for entry in iter_articles(fetch, settings.sitemap_url, settings.article_path_pattern)
    ]
