import sqlite3
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from knowledge.ingest.sitemap import SitemapEntry


class PageStatus(StrEnum):
    NEW = "new"
    CHANGED = "changed"
    UNCHANGED = "unchanged"
    REMOVED = "removed"
    FAILED = "failed"


# Pages in these states still need a fetch.
PENDING = (PageStatus.NEW, PageStatus.CHANGED, PageStatus.FAILED)


@dataclass(frozen=True)
class PendingPage:
    url: str
    article_id: str
    content_hash: str | None


@dataclass(frozen=True)
class DiffSummary:
    total: int
    new: int
    changed: int
    unchanged: int
    failed: int
    removed: int


class Manifest:
    """One row per page ever seen. Pages that leave the sitemap are deactivated, never deleted."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    def apply_sitemap(self, entries: Iterable[SitemapEntry]) -> DiffSummary:
        seen: set[str] = set()
        with self._conn:
            for seq, entry in enumerate(entries):
                seen.add(entry.url)
                self._apply_entry(seq, entry)
            removed = self._deactivate_missing(seen)
        counts = dict(
            self._conn.execute(
                "SELECT status, COUNT(*) FROM pages WHERE active = 1 GROUP BY status"
            ).fetchall()
        )
        return DiffSummary(
            total=len(seen),
            new=counts.get(PageStatus.NEW, 0),
            changed=counts.get(PageStatus.CHANGED, 0),
            unchanged=counts.get(PageStatus.UNCHANGED, 0),
            failed=counts.get(PageStatus.FAILED, 0),
            removed=removed,
        )

    def _apply_entry(self, seq: int, entry: SitemapEntry) -> None:
        lastmod = entry.lastmod.isoformat() if entry.lastmod else None
        row = self._conn.execute(
            "SELECT lastmod, status, active FROM pages WHERE url = ?", (entry.url,)
        ).fetchone()
        if row is None:
            self._conn.execute(
                "INSERT INTO pages (url, article_id, lastmod, status, seq) VALUES (?, ?, ?, ?, ?)",
                (entry.url, entry.article_id, lastmod, PageStatus.NEW, seq),
            )
            return

        status = PageStatus(row["status"])
        reappeared = not row["active"]
        # Without a lastmod we cannot tell, so fetch and let the content hash decide.
        modified = lastmod is None or lastmod != row["lastmod"]
        if reappeared or (status == PageStatus.UNCHANGED and modified):
            status = PageStatus.CHANGED
        self._conn.execute(
            "UPDATE pages SET lastmod = ?, status = ?, active = 1, seq = ? WHERE url = ?",
            (lastmod, status, seq, entry.url),
        )

    def _deactivate_missing(self, seen: set[str]) -> int:
        active = [row[0] for row in self._conn.execute("SELECT url FROM pages WHERE active = 1")]
        missing = [(PageStatus.REMOVED, url) for url in active if url not in seen]
        self._conn.executemany("UPDATE pages SET status = ?, active = 0 WHERE url = ?", missing)
        return len(missing)

    def pending(self, limit: int | None = None) -> list[PendingPage]:
        placeholders = ", ".join("?" for _ in PENDING)
        rows = self._conn.execute(
            f"SELECT url, article_id, content_hash FROM pages"
            f" WHERE active = 1 AND status IN ({placeholders}) ORDER BY seq LIMIT ?",
            (*PENDING, -1 if limit is None else limit),
        ).fetchall()
        return [PendingPage(row["url"], row["article_id"], row["content_hash"]) for row in rows]

    def pending_count(self) -> int:
        placeholders = ", ".join("?" for _ in PENDING)
        row = self._conn.execute(
            f"SELECT COUNT(*) FROM pages WHERE active = 1 AND status IN ({placeholders})", PENDING
        ).fetchone()
        return int(row[0])

    def record_success(
        self, url: str, content_hash: str, attempts: int, fetched_at: datetime
    ) -> None:
        with self._conn:
            self._conn.execute(
                "UPDATE pages SET status = ?, content_hash = ?, attempts = attempts + ?,"
                " last_error = NULL, fetched_at = ? WHERE url = ?",
                (PageStatus.UNCHANGED, content_hash, attempts, fetched_at.isoformat(), url),
            )

    def record_failure(self, url: str, error: str, attempts: int, fetched_at: datetime) -> None:
        with self._conn:
            self._conn.execute(
                "UPDATE pages SET status = ?, attempts = attempts + ?, last_error = ?,"
                " fetched_at = ? WHERE url = ?",
                (PageStatus.FAILED, attempts, error, fetched_at.isoformat(), url),
            )

    def page(self, url: str) -> sqlite3.Row | None:
        row: sqlite3.Row | None = self._conn.execute(
            "SELECT * FROM pages WHERE url = ?", (url,)
        ).fetchone()
        return row
