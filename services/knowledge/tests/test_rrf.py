from knowledge.index.rrf import fuse


def test_items_found_by_both_retrievers_rank_first() -> None:
    fused = fuse({"vector": ["a", "b", "c"], "keyword": ["c", "d", "a"]}, k=60)

    assert [f.item for f in fused][:2] == ["a", "c"]
    assert fused[0].ranks == {"vector": 1, "keyword": 3}
    assert fused[0].score == 1 / 61 + 1 / 63


def test_equal_scores_break_on_best_rank_then_id() -> None:
    fused = fuse({"vector": ["x", "y"], "keyword": ["z", "w"]}, k=60)

    assert [f.item for f in fused] == ["x", "z", "w", "y"]
    assert fused[0].score == fused[1].score


def test_smaller_k_widens_the_gap_between_ranks() -> None:
    def gap(k: int) -> float:
        fused = fuse({"vector": ["a", "b"]}, k=k)
        return fused[0].score - fused[1].score

    assert gap(1) > gap(60)


def test_weights_favour_the_heavier_retriever() -> None:
    fused = fuse({"vector": ["v"], "keyword": ["k"]}, k=60, weights={"vector": 2.0, "keyword": 1.0})

    assert [f.item for f in fused] == ["v", "k"]
    assert fused[0].score == 2 / 61
