"""Chunks, vectors and the FTS5 keyword index in one SQLite file.

Vectors are normalised float32 blobs searched by brute-force cosine in numpy; see DESIGN.md
for why this replaces a vector database at this size.
"""

import json
import re
import sqlite3
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from knowledge.index.chunker import Chunk
from knowledge.index.embedder import Vectors

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY,
    chunk_id TEXT NOT NULL UNIQUE,
    article_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('text', 'image')),
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    section_path TEXT NOT NULL,
    image_refs TEXT NOT NULL,
    text TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    vector BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS chunks_article ON chunks (article_id);
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    search_text, tokenize = 'porter unicode61'
);
CREATE TABLE IF NOT EXISTS indexed_articles (
    article_id TEXT PRIMARY KEY,
    content_hash TEXT NOT NULL,
    indexed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS image_descriptions (
    image_hash TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt TEXT NOT NULL,
    described_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS image_urls (
    url TEXT PRIMARY KEY,
    image_hash TEXT NOT NULL REFERENCES image_descriptions (image_hash)
);
"""
# Words that match nearly every chunk and only add noise to a BM25 OR-query.
_STOPWORD_TEXT = (
    "a an and are as at be but by can do does for from how i if in is it me my of on "
    "or our so that the their there this to was we what when where which who why "
    "will with you your only more can get want need please pls hi hello thanks"
)
STOPWORDS = frozenset(_STOPWORD_TEXT.split())


@dataclass(frozen=True)
class StoredChunk:
    chunk_id: str
    article_id: str
    kind: str
    title: str
    url: str
    section_path: tuple[str, ...]
    image_refs: tuple[str, ...]
    text: str


class IndexStore:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.executescript(SCHEMA)

    def meta(self, key: str) -> str | None:
        row = self._conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
        return None if row is None else str(row[0])

    def set_meta(self, key: str, value: str) -> None:
        with self._conn:
            self._conn.execute(
                "INSERT INTO meta (key, value) VALUES (?, ?)"
                " ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                (key, value),
            )

    def clear_chunks(self) -> None:
        with self._conn:
            self._conn.execute("DELETE FROM chunks")
            self._conn.execute("DELETE FROM chunks_fts")
            self._conn.execute("DELETE FROM indexed_articles")
        self._bump_revision()

    def indexed_hashes(self) -> dict[str, str]:
        rows = self._conn.execute("SELECT article_id, content_hash FROM indexed_articles")
        return {row[0]: row[1] for row in rows}

    def chunk_hashes(self, article_id: str, kind: str | None = None) -> dict[str, str]:
        query = "SELECT chunk_id, content_hash FROM chunks WHERE article_id = ?"
        params: tuple[str, ...] = (article_id,)
        if kind is not None:
            query += " AND kind = ?"
            params = (article_id, kind)
        return {row[0]: row[1] for row in self._conn.execute(query, params)}

    def write_article(
        self,
        article_id: str,
        content_hash: str | None,
        upserts: list[tuple[Chunk, Vectors]],
        delete_ids: Iterable[str],
    ) -> None:
        """Apply one article's chunk changes atomically; content_hash None keeps its index state."""
        with self._conn:
            self._delete(delete_ids)
            for chunk, vector in upserts:
                self._upsert(chunk, vector)
            if content_hash is not None:
                self._conn.execute(
                    "INSERT INTO indexed_articles (article_id, content_hash, indexed_at)"
                    " VALUES (?, ?, ?) ON CONFLICT (article_id) DO UPDATE SET"
                    " content_hash = excluded.content_hash, indexed_at = excluded.indexed_at",
                    (article_id, content_hash, datetime.now(UTC).isoformat()),
                )
        self._bump_revision()

    def delete_article(self, article_id: str) -> int:
        ids = list(self.chunk_hashes(article_id))
        with self._conn:
            self._delete(ids)
            self._conn.execute("DELETE FROM indexed_articles WHERE article_id = ?", (article_id,))
        self._bump_revision()
        return len(ids)

    def _upsert(self, chunk: Chunk, vector: Vectors) -> None:
        row = self._conn.execute(
            "INSERT INTO chunks (chunk_id, article_id, kind, title, url, section_path,"
            " image_refs, text, content_hash, vector) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            " ON CONFLICT (chunk_id) DO UPDATE SET article_id = excluded.article_id,"
            " kind = excluded.kind, title = excluded.title, url = excluded.url,"
            " section_path = excluded.section_path, image_refs = excluded.image_refs,"
            " text = excluded.text, content_hash = excluded.content_hash,"
            " vector = excluded.vector RETURNING id",
            (
                chunk.chunk_id,
                chunk.article_id,
                chunk.kind,
                chunk.title,
                chunk.url,
                json.dumps(chunk.section_path),
                json.dumps(chunk.image_refs),
                chunk.text,
                chunk.content_hash,
                np.asarray(vector, dtype=np.float32).tobytes(),
            ),
        ).fetchone()
        self._conn.execute("DELETE FROM chunks_fts WHERE rowid = ?", (row[0],))
        self._conn.execute(
            "INSERT INTO chunks_fts (rowid, search_text) VALUES (?, ?)", (row[0], chunk.search_text)
        )

    def _delete(self, chunk_ids: Iterable[str]) -> None:
        for chunk_id in chunk_ids:
            row = self._conn.execute(
                "DELETE FROM chunks WHERE chunk_id = ? RETURNING id", (chunk_id,)
            ).fetchone()
            if row is not None:
                self._conn.execute("DELETE FROM chunks_fts WHERE rowid = ?", (row[0],))

    def _bump_revision(self) -> None:
        self.set_meta("revision", str(int(self.meta("revision") or 0) + 1))

    def revision(self) -> int:
        return int(self.meta("revision") or 0)

    def vectors(self) -> tuple[list[str], Vectors]:
        rows = self._conn.execute("SELECT chunk_id, vector FROM chunks ORDER BY id").fetchall()
        if not rows:
            return [], np.zeros((0, 0), dtype=np.float32)
        matrix = np.vstack([np.frombuffer(row[1], dtype=np.float32) for row in rows])
        return [row[0] for row in rows], matrix

    def keyword_search(self, query: str, limit: int) -> list[tuple[str, float]]:
        # Letters only: numbers in questions ("10 per page") match numbered steps everywhere.
        terms = [t for t in re.findall(r"[^\W\d_]+", query.lower()) if t not in STOPWORDS]
        if not terms:
            return []
        match = " OR ".join(f'"{term}"' for term in dict.fromkeys(terms))
        rows = self._conn.execute(
            "SELECT c.chunk_id, bm25(chunks_fts) AS rank FROM chunks_fts"
            " JOIN chunks c ON c.id = chunks_fts.rowid WHERE chunks_fts MATCH ?"
            " ORDER BY rank LIMIT ?",
            (match, limit),
        ).fetchall()
        # bm25() is lower-is-better; flip it so every retriever reports higher-is-better.
        return [(row[0], -float(row[1])) for row in rows]

    def chunks(self, chunk_ids: list[str]) -> dict[str, StoredChunk]:
        if not chunk_ids:
            return {}
        placeholders = ", ".join("?" for _ in chunk_ids)
        rows = self._conn.execute(
            "SELECT chunk_id, article_id, kind, title, url, section_path, image_refs, text"
            f" FROM chunks WHERE chunk_id IN ({placeholders})",
            chunk_ids,
        ).fetchall()
        return {
            row["chunk_id"]: StoredChunk(
                chunk_id=row["chunk_id"],
                article_id=row["article_id"],
                kind=row["kind"],
                title=row["title"],
                url=row["url"],
                section_path=tuple(json.loads(row["section_path"])),
                image_refs=tuple(json.loads(row["image_refs"])),
                text=row["text"],
            )
            for row in rows
        }

    def counts(self) -> dict[str, int]:
        row = self._conn.execute(
            "SELECT (SELECT COUNT(*) FROM chunks WHERE kind = 'text'),"
            " (SELECT COUNT(*) FROM chunks WHERE kind = 'image'),"
            " (SELECT COUNT(*) FROM chunks_fts), (SELECT COUNT(*) FROM indexed_articles),"
            " (SELECT COUNT(*) FROM image_descriptions)"
        ).fetchone()
        keys = ("text_chunks", "image_chunks", "fts_rows", "articles", "image_descriptions")
        return dict(zip(keys, (int(v) for v in row), strict=True))

    def description_for_url(self, url: str) -> str | None:
        row = self._conn.execute(
            "SELECT d.description FROM image_urls u JOIN image_descriptions d USING (image_hash)"
            " WHERE u.url = ?",
            (url,),
        ).fetchone()
        return None if row is None else str(row[0])

    def description_for_hash(self, image_hash: str) -> str | None:
        row = self._conn.execute(
            "SELECT description FROM image_descriptions WHERE image_hash = ?", (image_hash,)
        ).fetchone()
        return None if row is None else str(row[0])

    def described_urls(self) -> set[str]:
        return {row[0] for row in self._conn.execute("SELECT url FROM image_urls")}

    def save_description(
        self, url: str, image_hash: str, description: str, model: str, prompt: str
    ) -> None:
        with self._conn:
            self._conn.execute(
                "INSERT OR IGNORE INTO image_descriptions"
                " (image_hash, description, model, prompt, described_at) VALUES (?, ?, ?, ?, ?)",
                (image_hash, description, model, prompt, datetime.now(UTC).isoformat()),
            )
            self._conn.execute(
                "INSERT OR REPLACE INTO image_urls (url, image_hash) VALUES (?, ?)",
                (url, image_hash),
            )

    def close(self) -> None:
        self._conn.close()
