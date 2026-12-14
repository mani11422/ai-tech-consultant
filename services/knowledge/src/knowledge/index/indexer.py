import time
from dataclasses import dataclass, field

import numpy as np
import structlog

from knowledge.index.chunker import Chunk, Chunker, SourceArticle
from knowledge.index.embedder import Embedder
from knowledge.index.images import image_chunk
from knowledge.index.source import IngestSource, SourceImage
from knowledge.index.store import IndexStore
from knowledge.settings import Settings

log = structlog.get_logger()


@dataclass
class IndexReport:
    articles_active: int = 0
    indexed: int = 0
    unchanged: int = 0
    removed: int = 0
    chunks_written: int = 0
    chunks_deleted: int = 0
    rebuilt: bool = False
    totals: dict[str, int] = field(default_factory=dict)
    seconds: float = 0.0

    def line(self) -> str:
        totals = " ".join(f"{key}={value}" for key, value in self.totals.items())
        return (
            f"index active={self.articles_active} indexed={self.indexed}"
            f" unchanged={self.unchanged} removed={self.removed}"
            f" chunks_written={self.chunks_written} chunks_deleted={self.chunks_deleted}"
            f" rebuilt={str(self.rebuilt).lower()} | {totals} duration={self.seconds:.1f}s"
        )


class Indexer:
    def __init__(
        self,
        source: IngestSource,
        store: IndexStore,
        embedder: Embedder,
        chunker: Chunker,
        config_key: str,
    ) -> None:
        self._source = source
        self._store = store
        self._embedder = embedder
        self._chunker = chunker
        self._config_key = config_key

    def run(self) -> IndexReport:
        started = time.monotonic()
        report = IndexReport(rebuilt=self._reset_if_config_changed())
        articles = self._source.active_articles()
        report.articles_active = len(articles)
        indexed = self._store.indexed_hashes()

        changed = [a for a in articles if indexed.get(a.article_id) != a.content_hash]
        report.unchanged = len(articles) - len(changed)
        images = self._images_by_article([a.article_id for a in changed])
        for article in changed:
            written, deleted = self.index_article(article, images.get(article.article_id, []))
            report.indexed += 1
            report.chunks_written += written
            report.chunks_deleted += deleted

        active_ids = {a.article_id for a in articles}
        for article_id in set(indexed) - active_ids:
            report.chunks_deleted += self._store.delete_article(article_id)
            report.removed += 1

        report.totals = self._store.counts()
        report.seconds = time.monotonic() - started
        return report

    def index_article(self, article: SourceArticle, images: list[SourceImage]) -> tuple[int, int]:
        """Replace an article's chunks, re-embedding only chunks whose content changed."""
        chunks = self._chunker.chunk(article) + self._image_chunks(article, images)
        existing = self._store.chunk_hashes(article.article_id)
        to_write = [c for c in chunks if existing.get(c.chunk_id) != c.content_hash]
        stale = set(existing) - {c.chunk_id for c in chunks}
        self._store.write_article(
            article.article_id, article.content_hash, self._embed(to_write), stale
        )
        log.debug("article_indexed", article_id=article.article_id, written=len(to_write))
        return len(to_write), len(stale)

    def add_image_chunk(self, chunk: Chunk) -> None:
        self._store.write_article(chunk.article_id, None, self._embed([chunk]), [])

    def _embed(self, chunks: list[Chunk]) -> list[tuple[Chunk, np.typing.NDArray[np.float32]]]:
        if not chunks:
            return []
        vectors = self._embedder.embed_documents([c.search_text for c in chunks])
        return list(zip(chunks, vectors, strict=True))

    def _image_chunks(self, article: SourceArticle, images: list[SourceImage]) -> list[Chunk]:
        chunks = []
        for image in images:
            description = self._store.description_for_url(image.url)
            if description is not None:
                chunks.append(image_chunk(article, image, description))
        return chunks

    def _images_by_article(self, article_ids: list[str]) -> dict[str, list[SourceImage]]:
        grouped: dict[str, list[SourceImage]] = {}
        if not article_ids:
            return grouped
        for image in self._source.images(article_ids):
            grouped.setdefault(image.article_id, []).append(image)
        return grouped

    def _reset_if_config_changed(self) -> bool:
        # Chunks from another strategy or embedding model are not comparable; start over.
        current = self._store.meta("config")
        if current == self._config_key:
            return False
        if current is not None:
            self._store.clear_chunks()
        self._store.set_meta("config", self._config_key)
        return current is not None


def config_key(settings: Settings) -> str:
    """Everything that changes chunk boundaries or vectors; a different key forces a rebuild."""
    return "|".join(
        str(part)
        for part in (
            settings.chunk_strategy,
            settings.chunk_min_tokens,
            settings.chunk_max_tokens,
            settings.chunk_overlap_tokens,
            settings.chunk_lead_in_max_tokens,
            settings.fixed_chunk_tokens,
            settings.embedding_model,
        )
    )
