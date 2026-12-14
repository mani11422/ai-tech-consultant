import sqlite3
from dataclasses import dataclass
from pathlib import Path

from knowledge.errors import SourceUnavailable
from knowledge.index.chunker import SourceArticle


@dataclass(frozen=True)
class SourceImage:
    article_id: str
    position: int
    url: str
    alt: str
    heading: str
    text_before: str
    text_after: str


class IngestSource:
    """Reads the crawl database without writing to it, so it is safe while a crawl is running."""

    def __init__(self, path: Path) -> None:
        if not path.is_file():
            raise SourceUnavailable(f"no ingest database at {path}; run npm run ingest first")
        self._conn = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
        self._conn.row_factory = sqlite3.Row

    def active_articles(self) -> list[SourceArticle]:
        rows = self._conn.execute(
            "SELECT a.article_id, a.url, a.title, a.body_md, a.content_hash FROM articles a"
            " WHERE EXISTS (SELECT 1 FROM pages p WHERE p.article_id = a.article_id"
            " AND p.active = 1) ORDER BY a.article_id"
        ).fetchall()
        return [SourceArticle(*row) for row in rows]

    def images(self, article_ids: list[str] | None = None) -> list[SourceImage]:
        query = (
            "SELECT article_id, position, url, alt, heading, text_before, text_after"
            " FROM article_images"
        )
        if article_ids is None:
            rows = self._conn.execute(f"{query} ORDER BY article_id, position").fetchall()
        else:
            placeholders = ", ".join("?" for _ in article_ids)
            rows = self._conn.execute(
                f"{query} WHERE article_id IN ({placeholders}) ORDER BY article_id, position",
                article_ids,
            ).fetchall()
        return [SourceImage(*row) for row in rows]

    def close(self) -> None:
        self._conn.close()
