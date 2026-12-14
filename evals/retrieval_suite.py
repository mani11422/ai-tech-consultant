"""Retrieval quality and latency over evals/datasets/kb_cases.json. No LLM is involved."""

import json
import statistics
import sys
import time
from collections.abc import Callable
from pathlib import Path

from knowledge.errors import SourceUnavailable
from knowledge.index.chunker import create_chunker
from knowledge.index.embedder import Embedder, create_embedder
from knowledge.index.indexer import Indexer, config_key
from knowledge.index.retriever import Retriever, SearchMode
from knowledge.index.source import IngestSource
from knowledge.index.store import IndexStore
from knowledge.settings import Settings

CASES = Path(__file__).parent / "datasets" / "kb_cases.json"
TOP_K = 5


def settings_for(strategy: str) -> Settings:
    base = Settings()
    if strategy == "sections":
        return base
    path = base.index_db_path.with_name("eval_fixed.sqlite")
    return Settings(chunk_strategy=strategy, index_db_path=path)


def build_index(settings: Settings, embedder: Embedder) -> IndexStore:
    """Incremental, so it is a no-op when the index is already current."""
    source = IngestSource(settings.ingest_db_path)
    store = IndexStore(settings.index_db_path)
    Indexer(source, store, embedder, create_chunker(settings), config_key(settings)).run()
    source.close()
    return store


def rank_of_expected(urls: list[str], expected: list[str]) -> int | None:
    return next((rank for rank, url in enumerate(urls, start=1) if url in expected), None)


def timed(run: Callable[[], list[str]]) -> tuple[list[str], float]:
    started = time.perf_counter()
    result = run()
    return result, (time.perf_counter() - started) * 1000


def main() -> dict[str, object]:
    cases = json.loads(CASES.read_text(encoding="utf-8"))["cases"]
    answerable = [c for c in cases if c["expected_urls"]]
    unanswerable = [c for c in cases if not c["expected_urls"]]
    embedder = create_embedder(Settings())
    metrics: list[dict[str, object]] = []
    misses: list[dict[str, object]] = []

    def add(variant: str, metric: str, value: float, unit: str, n: int) -> None:
        metrics.append(
            {"variant": variant, "metric": metric, "value": round(value, 3), "unit": unit, "n": n}
        )

    def evaluate_strategy(strategy: str) -> None:
        settings = settings_for(strategy)
        store = build_index(settings, embedder)
        retriever = Retriever(store, embedder, settings)
        retriever.search("warm up", SearchMode.HYBRID, TOP_K)
        add(strategy, "chunks", store.counts()["text_chunks"], "count", 1)

        for mode in SearchMode:
            ranks: dict[str, int | None] = {}
            latencies = []
            for case in answerable:
                question = case["question"]
                if mode is SearchMode.KEYWORD:
                    # Keyword search alone needs no embedding, so time it without one.
                    ids, elapsed = timed(
                        lambda q=question: [i for i, _ in store.keyword_search(q, TOP_K)]
                    )
                    chunks = store.chunks(ids)
                    urls = [chunks[i].url for i in ids]
                else:
                    urls, elapsed = timed(
                        lambda q=question, m=mode: [
                            h.chunk.url for h in retriever.search(q, m, TOP_K)
                        ]
                    )
                ranks[case["id"]] = rank_of_expected(urls, case["expected_urls"])
                latencies.append(elapsed)
            variant = f"{strategy}/{mode.value}"
            n = len(answerable)
            add(variant, "hit@1", sum(r == 1 for r in ranks.values()) / n, "ratio", n)
            add(variant, "hit@5", sum(r is not None for r in ranks.values()) / n, "ratio", n)
            add(variant, "mrr@5", sum(1 / r for r in ranks.values() if r) / n, "ratio", n)
            email = [ranks[c["id"]] for c in answerable if c["style"] == "email"]
            add(
                variant,
                "hit@5_email",
                sum(r is not None for r in email) / len(email),
                "ratio",
                len(email),
            )
            add(variant, "median_latency", statistics.median(latencies), "ms", n)
            misses.extend(
                [
                    {"variant": variant, "case": case_id}
                    for case_id, rank in ranks.items()
                    if rank is None
                ]
            )

        def abstains(question: str) -> bool:
            hits = retriever.search(question, SearchMode(settings.search_default_mode), TOP_K)
            return max((h.similarity for h in hits), default=0.0) < settings.relevance_threshold

        refused = sum(abstains(c["question"]) for c in unanswerable)
        wrongly = sum(abstains(c["question"]) for c in answerable)
        add(
            strategy,
            "abstained_on_unanswerable",
            refused / len(unanswerable),
            "ratio",
            len(unanswerable),
        )
        add(
            strategy, "abstained_on_answerable", wrongly / len(answerable), "ratio", len(answerable)
        )
        store.close()

    for strategy in ("sections", "fixed"):
        evaluate_strategy(strategy)

    return {
        "metrics": metrics,
        "notes": [f"Relevance threshold {Settings().relevance_threshold}, top {TOP_K} chunks."],
        "misses": misses,
    }


if __name__ == "__main__":
    try:
        result = main()
    except SourceUnavailable as exc:
        result = {"skipped": str(exc)}
    sys.stdout.write(f"RESULT {json.dumps(result)}\n")
