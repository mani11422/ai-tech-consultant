from collections import Counter
from pathlib import Path

import httpx
import pytest

from knowledge.ingest.articles import ArticleStore
from knowledge.ingest.crawler import Crawler, Fetcher, FetchFailed, RequestPacer
from knowledge.ingest.database import open_database
from knowledge.ingest.manifest import Manifest
from knowledge.ingest.robots import RobotsPolicy
from knowledge.ingest.sitemap import SitemapEntry
from knowledge.settings import Settings
from tests.ingest_support import (
    Handler,
    RecordingSleep,
    article_html,
    article_url,
    ingest_settings,
)

URL = article_url("1")


class Killed(BaseException):
    """Stands in for the process being killed mid-run; not caught as an ordinary page error."""


def make_fetcher(settings: Settings, handler: Handler, sleep: RecordingSleep) -> Fetcher:
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return Fetcher(client, settings, RequestPacer(0.0, sleep), sleep)


def sequence(*responses: httpx.Response | Exception) -> Handler:
    remaining = list(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        step = remaining.pop(0)
        if isinstance(step, Exception):
            raise step
        return step

    return handler


async def test_retries_429_5xx_and_timeouts_with_growing_backoff(tmp_path: Path) -> None:
    settings = ingest_settings(tmp_path, crawl_max_attempts=4)
    sleep = RecordingSleep()
    handler = sequence(
        httpx.Response(429),
        httpx.Response(503),
        httpx.ReadTimeout("slow"),
        httpx.Response(200, text="ok"),
    )

    fetched = await make_fetcher(settings, handler, sleep).get(URL)

    assert (fetched.text, fetched.attempts) == ("ok", 4)
    first, second, third = sleep.delays
    assert 0.5 <= first <= 1.0
    assert 1.0 <= second <= 2.0
    assert 2.0 <= third <= 4.0


async def test_retry_after_header_is_honoured(tmp_path: Path) -> None:
    sleep = RecordingSleep()
    handler = sequence(httpx.Response(429, headers={"Retry-After": "7"}), httpx.Response(200))

    await make_fetcher(ingest_settings(tmp_path), handler, sleep).get(URL)

    assert sleep.delays == [7.0]


async def test_gives_up_after_max_attempts(tmp_path: Path) -> None:
    handler = sequence(*(httpx.Response(500) for _ in range(3)))

    with pytest.raises(FetchFailed) as failure:
        await make_fetcher(ingest_settings(tmp_path), handler, RecordingSleep()).get(URL)
    assert (failure.value.reason, failure.value.attempts) == ("http 500", 3)


@pytest.mark.parametrize("status", [404, 410])
async def test_gone_pages_are_not_retried(tmp_path: Path, status: int) -> None:
    sleep = RecordingSleep()
    handler = sequence(httpx.Response(status))

    with pytest.raises(FetchFailed) as failure:
        await make_fetcher(ingest_settings(tmp_path), handler, sleep).get(URL)
    assert failure.value.attempts == 1
    assert sleep.delays == []


class Site:
    """A fake help center that counts requests per URL."""

    def __init__(self, pages: dict[str, httpx.Response]) -> None:
        self.pages = pages
        self.requests: Counter[str] = Counter()
        self.kill_after: int | None = None

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.kill_after is not None and sum(self.requests.values()) >= self.kill_after:
            raise Killed
        url = str(request.url)
        self.requests[url] += 1
        return self.pages.get(url, httpx.Response(404))


def setup_crawl(
    tmp_path: Path, site: Site, robots: RobotsPolicy | None = None
) -> tuple[Crawler, Manifest, ArticleStore]:
    settings = ingest_settings(tmp_path)
    conn = open_database(settings.ingest_db_path)
    manifest, articles = Manifest(conn), ArticleStore(conn)
    fetcher = make_fetcher(settings, site.handler, RecordingSleep())
    crawler = Crawler(fetcher, settings, robots or RobotsPolicy.allow_all(), manifest, articles)
    return crawler, manifest, articles


def page(article_id: str, title: str = "Title") -> tuple[str, httpx.Response]:
    return article_url(article_id), httpx.Response(200, text=article_html(title, "<p>Body</p>"))


def entries(*ids: str) -> list[SitemapEntry]:
    return [SitemapEntry(article_url(i), i, None) for i in ids]


async def test_resumes_after_interruption_without_refetching_done_pages(tmp_path: Path) -> None:
    ids = [str(i) for i in range(1, 7)]
    site = Site(dict(page(i) for i in ids))
    crawler, manifest, _ = setup_crawl(tmp_path, site)
    manifest.apply_sitemap(entries(*ids))
    site.kill_after = 3

    with pytest.raises(BaseExceptionGroup):
        await crawler.run(manifest.pending())
    assert manifest.pending_count() == 3

    site.kill_after = None
    resumed, manifest, articles = setup_crawl(tmp_path, site)
    stats = await resumed.run(manifest.pending())

    assert stats.stored == 3
    assert manifest.pending_count() == 0
    assert articles.count() == 6
    assert set(site.requests.values()) == {1}


async def test_a_failing_page_does_not_stop_the_others(tmp_path: Path) -> None:
    site = Site(
        dict(
            [
                page("1"),
                (article_url("2"), httpx.Response(200, text="<html>no article</html>")),
                page("4"),
            ]
        )
    )
    crawler, manifest, articles = setup_crawl(tmp_path, site)
    manifest.apply_sitemap(entries("1", "2", "3", "4"))

    stats = await crawler.run(manifest.pending())

    assert (stats.stored, stats.failed) == (2, 2)
    assert articles.count() == 2
    assert manifest.page(article_url("3"))["last_error"] == "http 404"  # type: ignore[index]
    assert "no article body" in manifest.page(article_url("2"))["last_error"]  # type: ignore[index]


async def test_unchanged_content_is_not_stored_again(tmp_path: Path) -> None:
    site = Site(dict([page("1")]))
    crawler, manifest, _ = setup_crawl(tmp_path, site)
    manifest.apply_sitemap(entries("1"))
    await crawler.run(manifest.pending())

    manifest.apply_sitemap(entries("1"))  # no lastmod, so it is refetched
    again, manifest, _ = setup_crawl(tmp_path, site)
    stats = await again.run(manifest.pending())

    assert (stats.fetched, stats.stored, stats.same_content) == (1, 0, 1)
    assert manifest.page(article_url("1"))["status"] == "unchanged"  # type: ignore[index]


async def test_pages_disallowed_by_robots_are_never_requested(tmp_path: Path) -> None:
    site = Site(dict([page("1")]))
    robots = RobotsPolicy.parse("User-agent: *\nDisallow: /support/\n", "bot")
    crawler, manifest, _ = setup_crawl(tmp_path, site, robots)
    manifest.apply_sitemap(entries("1"))

    stats = await crawler.run(manifest.pending())

    assert stats.failed == 1
    assert site.requests == Counter()
    assert manifest.page(article_url("1"))["last_error"] == "disallowed by robots.txt"  # type: ignore[index]
