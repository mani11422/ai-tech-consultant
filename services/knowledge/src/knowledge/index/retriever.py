from dataclasses import dataclass
from enum import StrEnum

import numpy as np

from knowledge.index.embedder import Embedder, Vectors
from knowledge.index.rrf import fuse
from knowledge.index.store import IndexStore, StoredChunk
from knowledge.settings import Settings


class SearchMode(StrEnum):
    VECTOR = "vector"
    KEYWORD = "keyword"
    HYBRID = "hybrid"


@dataclass(frozen=True)
class SearchHit:
    chunk: StoredChunk
    score: float
    found_by: dict[str, int]
    # Cosine similarity to the query, whatever the mode; the only score comparable across queries.
    similarity: float


class Retriever:
    def __init__(self, store: IndexStore, embedder: Embedder, settings: Settings) -> None:
        self._store = store
        self._embedder = embedder
        self._candidates = settings.retrieval_candidates
        self._rrf_k = settings.rrf_k
        self._weights = {
            "vector": settings.rrf_weight_vector,
            "keyword": settings.rrf_weight_keyword,
        }
        self._revision = -1
        self._ids: list[str] = []
        self._rows: dict[str, int] = {}
        self._matrix: Vectors = np.zeros((0, 0), dtype=np.float32)

    def embed_query(self, query: str) -> Vectors:
        return self._embedder.embed_query(query)

    def search(
        self, query: str, mode: SearchMode, k: int, query_vector: Vectors | None = None
    ) -> list[SearchHit]:
        self._refresh()
        vector = self.embed_query(query) if query_vector is None else query_vector
        similarities = self._matrix @ vector if self._ids else np.zeros(0, dtype=np.float32)

        if mode is SearchMode.VECTOR:
            ranked = [(cid, s, {"vector": rank}) for rank, (cid, s) in self._vector(similarities)]
        elif mode is SearchMode.KEYWORD:
            ranked = [(cid, s, {"keyword": rank}) for rank, (cid, s) in self._keyword(query)]
        else:
            fused = fuse(
                {
                    "vector": [cid for _, (cid, _) in self._vector(similarities)],
                    "keyword": [cid for _, (cid, _) in self._keyword(query)],
                },
                self._rrf_k,
                self._weights,
            )
            ranked = [(f.item, f.score, f.ranks) for f in fused]

        top = ranked[:k]
        chunks = self._store.chunks([cid for cid, _, _ in top])
        return [
            SearchHit(
                chunk=chunks[cid],
                score=score,
                found_by=found_by,
                similarity=float(similarities[self._rows[cid]]) if cid in self._rows else 0.0,
            )
            for cid, score, found_by in top
            if cid in chunks
        ]

    def _vector(self, similarities: Vectors) -> list[tuple[int, tuple[str, float]]]:
        if not self._ids:
            return []
        count = min(self._candidates, len(self._ids))
        best = np.argpartition(-similarities, count - 1)[:count]
        best = best[np.argsort(-similarities[best])]
        return list(enumerate(((self._ids[i], float(similarities[i])) for i in best), start=1))

    def _keyword(self, query: str) -> list[tuple[int, tuple[str, float]]]:
        return list(enumerate(self._store.keyword_search(query, self._candidates), start=1))

    def _refresh(self) -> None:
        # Reload vectors only when the index changed since the last load.
        revision = self._store.revision()
        if revision != self._revision:
            self._ids, self._matrix = self._store.vectors()
            self._rows = {cid: row for row, cid in enumerate(self._ids)}
            self._revision = revision
