from pathlib import Path

import httpx
import pytest

from knowledge.errors import SourceUnavailable
from knowledge.ingest.run import Mode, run_ingest
from tests.ingest_support import SITE, article_html, article_url, ingest_settings, urlset

ROBOTS = "User-agent: *\nDisallow: /support/search\n"


def site(robots: httpx.Response, article_ids: list[str]) -> httpx.MockTransport:
    sitemap = urlset(*((article_url(i), "2026-01-01") for i in article_ids))
    pages = {
        f"{SITE}/robots.txt": robots,
        f"{SITE}/support/sitemap.xml": httpx.Response(200, text=sitemap),
        **{
            article_url(i): httpx.Response(200, text=article_html(f"Article {i}", "<p>x</p>"))
            for i in article_ids
        },
    }
    return httpx.MockTransport(lambda r: pages.get(str(r.url), httpx.Response(404)))


async def test_limit_then_resume_reports_progress(tmp_path: Path) -> None:
    settings = ingest_settings(tmp_path)
    transport = site(httpx.Response(200, text=ROBOTS), ["1", "2", "3"])

    first = await run_ingest(settings, Mode.LIMIT, limit=2, transport=transport)
    second = await run_ingest(settings, Mode.RESUME, transport=transport)

    assert first.line().startswith("ingest mode=limit sitemap=3 new=3 changed=0")
    assert "stored=2" in first.line()
    assert "pending=1" in first.line()
    assert second.sitemap is None
    assert (second.crawl.stored, second.pending_after, second.articles_total) == (1, 0, 3)


async def test_missing_robots_means_no_restrictions(tmp_path: Path) -> None:
    transport = site(httpx.Response(404), ["1"])

    report = await run_ingest(ingest_settings(tmp_path), Mode.FULL, transport=transport)

    assert report.crawl.stored == 1


async def test_unreadable_robots_aborts_before_crawling(tmp_path: Path) -> None:
    transport = site(httpx.Response(403), ["1"])

    with pytest.raises(SourceUnavailable, match=r"robots\.txt"):
        await run_ingest(ingest_settings(tmp_path), Mode.FULL, transport=transport)
