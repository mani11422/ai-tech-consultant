from collections.abc import Sequence
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import numpy as np
import numpy.typing as npt

from knowledge.settings import Settings

if TYPE_CHECKING:
    from fastembed import TextEmbedding

Vectors = npt.NDArray[np.float32]


class Embedder(Protocol):
    @property
    def name(self) -> str: ...

    def embed_documents(self, texts: Sequence[str]) -> Vectors: ...

    def embed_query(self, text: str) -> Vectors: ...


class FastEmbedder:
    """Local ONNX embeddings; the model loads on first use so CLIs that never embed stay fast."""

    def __init__(
        self, model_name: str, cache_dir: Path, batch_size: int, query_prefix: str
    ) -> None:
        self._model_name = model_name
        self._cache_dir = cache_dir
        self._batch_size = batch_size
        self._query_prefix = query_prefix
        self._model: TextEmbedding | None = None

    @property
    def name(self) -> str:
        return self._model_name

    def embed_documents(self, texts: Sequence[str]) -> Vectors:
        return normalise(np.array(list(self._load().embed(list(texts), self._batch_size))))

    def embed_query(self, text: str) -> Vectors:
        return self.embed_documents([f"{self._query_prefix}{text}"])[0]

    def _load(self) -> "TextEmbedding":
        if self._model is None:
            from fastembed import TextEmbedding

            self._model = TextEmbedding(self._model_name, cache_dir=str(self._cache_dir))
        return self._model


def normalise(vectors: npt.NDArray[np.floating]) -> Vectors:
    matrix = np.asarray(vectors, dtype=np.float32)
    norms = np.linalg.norm(matrix, axis=-1, keepdims=True)
    return matrix / np.where(norms == 0, 1.0, norms)


def create_embedder(settings: Settings) -> FastEmbedder:
    return FastEmbedder(
        settings.embedding_model,
        settings.embedding_cache_dir,
        settings.embedding_batch_size,
        settings.embedding_query_prefix,
    )
