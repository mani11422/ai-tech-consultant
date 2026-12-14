"""Weighted Reciprocal Rank Fusion: score(d) = sum of weight / (k + rank(d)), ranks from 1."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class Fused:
    item: str
    score: float
    ranks: dict[str, int]


def fuse(
    rankings: Mapping[str, Sequence[str]], k: int, weights: Mapping[str, float] | None = None
) -> list[Fused]:
    scores: dict[str, float] = {}
    ranks: dict[str, dict[str, int]] = {}
    for source, ranking in rankings.items():
        for rank, item in enumerate(ranking, start=1):
            if source in ranks.get(item, {}):
                continue
            weight = 1.0 if weights is None else weights.get(source, 1.0)
            scores[item] = scores.get(item, 0.0) + weight / (k + rank)
            ranks.setdefault(item, {})[source] = rank
    # Ties break on the best single rank, then the id, so results are stable across runs.
    ordered = sorted(scores, key=lambda item: (-scores[item], min(ranks[item].values()), item))
    return [Fused(item=item, score=scores[item], ranks=ranks[item]) for item in ordered]
