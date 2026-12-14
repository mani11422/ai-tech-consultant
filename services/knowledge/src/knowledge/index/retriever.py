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
        self._matrix: Vectors = np.zeros((0, 0), dtype=np.float32)

    def search(self, query: str, mode: SearchMode, k: int) -> list[SearchHit]:
        if mode is SearchMode.VECTOR:
            ranked = [(cid, score, {"vector": rank}) for rank, (cid, score) in self._vector(query)]
        elif mode is SearchMode.KEYWORD:
            ranked = [
                (cid, score, {"keyword": rank}) for rank, (cid, score) in self._keyword(query)
            ]
        else:
            fused = fuse(
                {
                    "vector": [cid for _, (cid, _) in self._vector(query)],
                    "keyword": [cid for _, (cid, _) in self._keyword(query)],
                },
                self._rrf_k,
                self._weights,
            )
            ranked = [(f.item, f.score, f.ranks) for f in fused]

        top = ranked[:k]
        chunks = self._store.chunks([cid for cid, _, _ in top])
        return [
            SearchHit(chunk=chunks[cid], score=score, found_by=found_by)
            for cid, score, found_by in top
            if cid in chunks
        ]

    def _vector(self, query: str) -> list[tuple[int, tuple[str, float]]]:
        self._refresh()
        if not self._ids:
            return []
        scores = self._matrix @ self._embedder.embed_query(query)
        count = min(self._candidates, len(self._ids))
        best = np.argpartition(-scores, count - 1)[:count]
        best = best[np.argsort(-scores[best])]
        return list(enumerate(((self._ids[i], float(scores[i])) for i in best), start=1))

    def _keyword(self, query: str) -> list[tuple[int, tuple[str, float]]]:
        return list(enumerate(self._store.keyword_search(query, self._candidates), start=1))

    def _refresh(self) -> None:
        # Reload vectors only when the index changed since the last load.
        revision = self._store.revision()
        if revision != self._revision:
            self._ids, self._matrix = self._store.vectors()
            self._revision = revision
