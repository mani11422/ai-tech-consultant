import re

import pytest

from knowledge.index.chunker import FixedChunker, SectionChunker, estimate_tokens
from tests.index_support import article

MAX = 500
LEAD_IN = "To change the logo shown in the header of every page:"
TABLE_HEADER = "| Setting | What it does |\n| --- | --- |"


def section_chunker() -> SectionChunker:
    return SectionChunker(min_tokens=350, max_tokens=MAX, overlap_tokens=60, lead_in_max_tokens=80)


def long_body() -> str:
    intro = " ".join(
        f"Sentence {n} explains the website design options in plain words." for n in range(60)
    )
    steps = "\n".join(
        f"{n}. Open Settings » Design and choose option number {n} for the header logo."
        for n in range(1, 41)
    )
    rows = "\n".join(
        f"| Option {n} | Controls the layout of block {n} on the page |" for n in range(80)
    )
    return (
        "## Overview\n\nA short overview.\n\n"
        f"## Change the logo\n\n{intro}\n\n{LEAD_IN}\n\n{steps}\n\n"
        "![logo screen](https://cdn.example.com/logo.png)\n\n"
        f"## Settings reference\n\nEach setting is listed below.\n\n{TABLE_HEADER}\n{rows}\n"
    )


def words(text: str) -> set[str]:
    return set(re.findall(r"[A-Za-z]+\d*|\d+", text))


@pytest.mark.parametrize("chunker", [section_chunker(), FixedChunker(MAX)])
def test_chunks_fit_the_budget_and_cover_the_article(
    chunker: SectionChunker | FixedChunker,
) -> None:
    source = article("1", long_body())
    chunks = chunker.chunk(source)

    assert all(estimate_tokens(c.text) <= MAX for c in chunks)
    body_words = words(re.sub(r"!\[[^\]]*\]\([^)]*\)", "", source.body_md))
    assert body_words <= set().union(*(words(c.text) for c in chunks))


def test_lead_in_stays_with_the_first_step() -> None:
    chunks = section_chunker().chunk(article("1", long_body()))

    first_step = next(c for c in chunks if "1. Open Settings" in c.text)
    assert LEAD_IN in first_step.text


def test_every_table_chunk_repeats_the_header() -> None:
    chunks = section_chunker().chunk(article("1", long_body()))

    table_chunks = [c for c in chunks if "| Option" in c.text]
    assert len(table_chunks) > 1
    assert all(TABLE_HEADER in c.text for c in table_chunks)


def test_short_sections_merge_and_long_sections_overlap() -> None:
    chunks = section_chunker().chunk(article("1", long_body()))

    logo = [c for c in chunks if c.section_path == ("Change the logo",)]
    assert len(logo) > 1
    tail_of_first = logo[0].text.split()[-5:]
    assert " ".join(tail_of_first) in logo[1].text
    assert chunks[0].section_path == ("Overview",)


def test_section_path_and_image_refs() -> None:
    chunks = section_chunker().chunk(article("1", long_body()))

    with_image = [c for c in chunks if c.image_refs]
    assert [c.image_refs for c in with_image] == [("https://cdn.example.com/logo.png",)]
    assert with_image[0].section_path == ("Change the logo",)
    assert "cdn.example.com" not in with_image[0].text


def test_ids_are_unique_and_stable() -> None:
    source = article("1", long_body())
    first = section_chunker().chunk(source)
    second = section_chunker().chunk(source)

    assert [c.chunk_id for c in first] == [c.chunk_id for c in second]
    assert len({c.chunk_id for c in first}) == len(first)
    assert [c.content_hash for c in first] == [c.content_hash for c in second]


def test_editing_one_section_changes_only_its_chunks() -> None:
    before = section_chunker().chunk(article("1", long_body()))
    after = section_chunker().chunk(
        article("1", long_body().replace("A short overview.", "A shorter overview."))
    )

    pairs_before = {(c.chunk_id, c.content_hash) for c in before}
    changed = [c for c in after if (c.chunk_id, c.content_hash) not in pairs_before]
    assert [c.section_path for c in changed] == [("Overview",)]
