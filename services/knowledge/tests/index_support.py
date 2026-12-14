import hashlib
import sqlite3
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from knowledge.index.chunker import SourceArticle, create_chunker
from knowledge.index.embedder import Vectors, normalise
from knowledge.index.indexer import Indexer, config_key
from knowledge.index.source import IngestSource
from knowledge.index.store import IndexStore
from knowledge.ingest.database import open_database
from knowledge.settings import Settings

DIMENSIONS = 16


class FakeEmbedder:
    """Hashed bag of words: deterministic and offline, and queries share words with chunks."""

    name = "fake"

    def __init__(self) -> None:
        self.embedded: list[str] = []

    def embed_documents(self, texts: Sequence[str]) -> Vectors:
        self.embedded.extend(texts)
        return normalise(np.array([self._vector(t) for t in texts]).reshape(-1, DIMENSIONS))

    def embed_query(self, text: str) -> Vectors:
        return normalise(self._vector(text))

    @staticmethod
    def _vector(text: str) -> Vectors:
        vector = np.zeros(DIMENSIONS, dtype=np.float32)
        for word in text.lower().split():
            vector[int(hashlib.sha256(word.encode()).hexdigest(), 16) % DIMENSIONS] += 1.0
        return vector


@dataclass
class IngestFixture:
    """Writes a crawl database the way the crawler leaves it."""

    path: Path
    conn: sqlite3.Connection = field(init=False)

    def __post_init__(self) -> None:
        self.conn = open_database(self.path)

    def add(self, article_id: str, title: str, body_md: str, active: bool = True) -> None:
        url = f"https://help.example.com/support/solutions/articles/{article_id}-a"
        content_hash = hashlib.sha256(f"{title}\n{body_md}".encode()).hexdigest()
        with self.conn:
            self.conn.execute(
                "INSERT INTO pages (url, article_id, status, active, seq, content_hash)"
                " VALUES (?, ?, 'unchanged', ?, 0, ?) ON CONFLICT (url) DO UPDATE SET"
                " active = excluded.active, content_hash = excluded.content_hash",
                (url, article_id, int(active), content_hash),
            )
            self.conn.execute(
                "INSERT INTO articles (article_id, url, title, body_md, content_hash, fetched_at)"
                " VALUES (?, ?, ?, ?, ?, '2026-12-01T00:00:00+00:00') ON CONFLICT (article_id)"
                " DO UPDATE SET title = excluded.title, body_md = excluded.body_md,"
                " content_hash = excluded.content_hash",
                (article_id, url, title, body_md, content_hash),
            )

    def add_image(self, article_id: str, position: int, url: str, heading: str) -> None:
        with self.conn:
            self.conn.execute(
                "INSERT INTO article_images VALUES (?, ?, ?, '', ?, 'before', 'after')",
                (article_id, position, url, heading),
            )

    def deactivate(self, article_id: str) -> None:
        with self.conn:
            self.conn.execute("UPDATE pages SET active = 0 WHERE article_id = ?", (article_id,))


def index_settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "ingest_db_path": tmp_path / "ingest.sqlite",
        "index_db_path": tmp_path / "index.sqlite",
        "LLM_LEDGER_PATH": tmp_path / "ledger.sqlite",
        **overrides,
    }
    return Settings(**values)  # type: ignore[arg-type]


def make_indexer(settings: Settings, embedder: FakeEmbedder) -> tuple[Indexer, IndexStore]:
    store = IndexStore(settings.index_db_path)
    source = IngestSource(settings.ingest_db_path)
    indexer = Indexer(source, store, embedder, create_chunker(settings), config_key(settings))
    return indexer, store


def article(article_id: str, body_md: str, title: str = "An article") -> SourceArticle:
    return SourceArticle(
        article_id=article_id,
        url=f"https://help.example.com/support/solutions/articles/{article_id}-a",
        title=title,
        body_md=body_md,
        content_hash=hashlib.sha256(body_md.encode()).hexdigest(),
    )
