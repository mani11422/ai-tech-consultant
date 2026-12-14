from knowledge.citations import map_citations


def test_markers_are_renumbered_to_the_order_sources_are_listed() -> None:
    cited = map_citations("Open Domains [3]. Add a record [1][3].", [1, 3], block_count=3)

    assert cited.blocks == [3, 1]
    assert cited.answer == "Open Domains [1]. Add a record [2][1]."


def test_unknown_ids_are_dropped_from_text_and_list() -> None:
    cited = map_citations("Do this [9]. Then that [2] [0].", [9, 2, 7], block_count=2)

    assert cited.blocks == [2]
    assert cited.answer == "Do this. Then that [1]."


def test_ids_listed_without_a_marker_are_still_sources() -> None:
    cited = map_citations("Plain answer [2].", [1, 2], block_count=2)

    assert cited.blocks == [2, 1]
