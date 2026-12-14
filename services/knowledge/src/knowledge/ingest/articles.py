import sqlite3
from dataclasses import astuple
from datetime import datetime

from knowledge.ingest.parser import ArticleImage, ParsedArticle


class ArticleStore:
    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    def save(self, article: ParsedArticle, url: str, fetched_at: datetime) -> None:
        with self._conn:
            self._conn.execute(
                "INSERT INTO articles (article_id, url, title, body_md, content_hash, fetched_at)"
                " VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (article_id) DO UPDATE SET"
                " url = excluded.url, title = excluded.title, body_md = excluded.body_md,"
                " content_hash = excluded.content_hash, fetched_at = excluded.fetched_at",
                (
                    article.article_id,
                    url,
                    article.title,
                    article.body_md,
                    article.content_hash,
                    fetched_at.isoformat(),
                ),
            )
            self._conn.execute(
                "DELETE FROM article_images WHERE article_id = ?", (article.article_id,)
            )
            self._conn.executemany(
                "INSERT INTO article_images (article_id, position, url, alt, heading,"
                " text_before, text_after) VALUES (?, ?, ?, ?, ?, ?, ?)",
                [(article.article_id, *astuple(image)) for image in article.images],
            )

    def get(self, article_id: str) -> ParsedArticle | None:
        row = self._conn.execute(
            "SELECT article_id, title, body_md FROM articles WHERE article_id = ?", (article_id,)
        ).fetchone()
        if row is None:
            return None
        images = self._conn.execute(
            "SELECT position, url, alt, heading, text_before, text_after FROM article_images"
            " WHERE article_id = ? ORDER BY position",
            (article_id,),
        ).fetchall()
        return ParsedArticle(
            article_id=row["article_id"],
            title=row["title"],
            body_md=row["body_md"],
            images=tuple(ArticleImage(*image) for image in images),
        )

    def count(self) -> int:
        return int(self._conn.execute("SELECT COUNT(*) FROM articles").fetchone()[0])
