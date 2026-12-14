from datetime import UTC, datetime
from pathlib import Path

import pytest

from knowledge.ingest.database import open_database
from knowledge.ingest.manifest import Manifest, PageStatus
from knowledge.ingest.sitemap import SitemapEntry
from tests.ingest_support import article_url

NOW = datetime(2026, 12, 14, tzinfo=UTC)
JAN = datetime(2026, 1, 1, tzinfo=UTC)
FEB = datetime(2026, 2, 1, tzinfo=UTC)


def entry(article_id: str, lastmod: datetime | None = JAN) -> SitemapEntry:
    return SitemapEntry(url=article_url(article_id), article_id=article_id, lastmod=lastmod)


@pytest.fixture
def manifest(tmp_path: Path) -> Manifest:
    return Manifest(open_database(tmp_path / "ingest.sqlite"))


def sync_all(manifest: Manifest) -> None:
    for page in manifest.pending():
        manifest.record_success(page.url, f"hash-{page.article_id}", attempts=1, fetched_at=NOW)


def test_first_sitemap_marks_everything_new(manifest: Manifest) -> None:
    summary = manifest.apply_sitemap([entry("1"), entry("2")])

    assert (summary.total, summary.new, summary.removed) == (2, 2, 0)
    assert [p.article_id for p in manifest.pending()] == ["1", "2"]


def test_diff_detects_changed_unchanged_and_removed(manifest: Manifest) -> None:
    manifest.apply_sitemap([entry("1"), entry("2"), entry("3")])
    sync_all(manifest)

    summary = manifest.apply_sitemap([entry("1"), entry("2", lastmod=FEB), entry("4")])

    assert (summary.new, summary.changed, summary.unchanged, summary.removed) == (1, 1, 1, 1)
    assert [p.article_id for p in manifest.pending()] == ["2", "4"]


def test_removed_pages_are_deactivated_not_deleted(manifest: Manifest) -> None:
    manifest.apply_sitemap([entry("1"), entry("2")])
    sync_all(manifest)

    manifest.apply_sitemap([entry("1")])

    row = manifest.page(article_url("2"))
    assert row is not None
    assert (row["status"], row["active"], row["content_hash"]) == ("removed", 0, "hash-2")


def test_a_page_that_returns_is_reactivated_and_refetched(manifest: Manifest) -> None:
    manifest.apply_sitemap([entry("1")])
    sync_all(manifest)
    manifest.apply_sitemap([])

    manifest.apply_sitemap([entry("1")])

    row = manifest.page(article_url("1"))
    assert row is not None
    assert (row["status"], row["active"]) == (PageStatus.CHANGED, 1)


def test_missing_lastmod_forces_a_refetch(manifest: Manifest) -> None:
    manifest.apply_sitemap([entry("1", lastmod=None)])
    sync_all(manifest)

    summary = manifest.apply_sitemap([entry("1", lastmod=None)])

    assert summary.changed == 1


def test_failed_pages_stay_pending_and_count_attempts(manifest: Manifest) -> None:
    manifest.apply_sitemap([entry("1")])
    manifest.record_failure(article_url("1"), "http 503", attempts=3, fetched_at=NOW)
    manifest.apply_sitemap([entry("1")])

    row = manifest.page(article_url("1"))
    assert row is not None
    assert (row["status"], row["attempts"], row["last_error"]) == ("failed", 3, "http 503")
    assert manifest.pending_count() == 1
