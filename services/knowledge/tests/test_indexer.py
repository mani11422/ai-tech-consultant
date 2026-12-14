from pathlib import Path

import pytest

from knowledge.index.retriever import Retriever, SearchMode
from tests.index_support import FakeEmbedder, IngestFixture, index_settings, make_indexer

LOGO = "## Change the logo\n\nOpen Settings » Design and upload a new logo image."
DOMAIN = "## Connect a domain\n\nPoint the domain DNS A record at the server address."


@pytest.fixture
def ingest(tmp_path: Path) -> IngestFixture:
    fixture = IngestFixture(tmp_path / "ingest.sqlite")
    fixture.add("101", "Logo", LOGO)
    fixture.add("102", "Domains", DOMAIN)
    return fixture


def test_reindex_without_changes_embeds_nothing(tmp_path: Path, ingest: IngestFixture) -> None:
    settings = index_settings(tmp_path)
    embedder = FakeEmbedder()
    indexer, store = make_indexer(settings, embedder)
    first = indexer.run()
    embedded_once = len(embedder.embedded)

    second = indexer.run()

    assert first.indexed == 2
    assert (second.indexed, second.unchanged, second.chunks_written) == (0, 2, 0)
    assert len(embedder.embedded) == embedded_once
    assert second.totals == first.totals
    assert store.counts()["fts_rows"] == store.counts()["text_chunks"]


def test_new_articles_are_picked_up_on_the_next_run(tmp_path: Path, ingest: IngestFixture) -> None:
    indexer, store = make_indexer(index_settings(tmp_path), FakeEmbedder())
    indexer.run()

    ingest.add("103", "Billing", "## Invoices\n\nDownload invoices from the billing page.")
    report = indexer.run()

    assert (report.indexed, report.unchanged) == (1, 2)
    assert store.counts()["articles"] == 3


def test_changed_article_replaces_its_chunks(tmp_path: Path, ingest: IngestFixture) -> None:
    indexer, store = make_indexer(index_settings(tmp_path), FakeEmbedder())
    indexer.run()

    ingest.add("101", "Logo", "## Logo size\n\nLogos display best at 300 by 100 pixels.")
    report = indexer.run()

    assert report.indexed == 1
    assert store.keyword_search("upload design", 10) == []
    assert len(store.keyword_search("pixels", 10)) == 1
    assert store.counts()["text_chunks"] == 2


def test_deactivated_article_loses_vectors_and_keyword_rows(
    tmp_path: Path, ingest: IngestFixture
) -> None:
    settings = index_settings(tmp_path)
    indexer, store = make_indexer(settings, FakeEmbedder())
    indexer.run()

    ingest.deactivate("102")
    report = indexer.run()

    assert report.removed == 1
    ids, matrix = store.vectors()
    assert matrix.shape[0] == len(ids) == 1
    assert store.keyword_search("domain DNS record", 10) == []
    assert store.counts()["fts_rows"] == 1
    for mode in SearchMode:
        hits = Retriever(store, FakeEmbedder(), settings).search("domain DNS record", mode, 5)
        assert all(hit.chunk.article_id != "102" for hit in hits)


def test_changing_the_chunk_strategy_rebuilds(tmp_path: Path, ingest: IngestFixture) -> None:
    make_indexer(index_settings(tmp_path), FakeEmbedder())[0].run()

    indexer, _ = make_indexer(index_settings(tmp_path, chunk_strategy="fixed"), FakeEmbedder())
    report = indexer.run()

    assert report.rebuilt is True
    assert report.indexed == 2


def test_search_modes_report_which_retriever_found_each_hit(
    tmp_path: Path, ingest: IngestFixture
) -> None:
    settings = index_settings(tmp_path)
    indexer, store = make_indexer(settings, FakeEmbedder())
    indexer.run()
    retriever = Retriever(store, FakeEmbedder(), settings)

    keyword = retriever.search("upload a new logo", SearchMode.KEYWORD, 3)
    vector = retriever.search("upload a new logo", SearchMode.VECTOR, 3)
    hybrid = retriever.search("upload a new logo", SearchMode.HYBRID, 3)

    assert [h.chunk.article_id for h in keyword] == ["101"]
    assert set(keyword[0].found_by) == {"keyword"}
    assert set(vector[0].found_by) == {"vector"}
    assert hybrid[0].chunk.article_id == "101"
    assert set(hybrid[0].found_by) == {"vector", "keyword"}


def test_keyword_queries_ignore_numbers(tmp_path: Path, ingest: IngestFixture) -> None:
    indexer, store = make_indexer(index_settings(tmp_path), FakeEmbedder())
    indexer.run()

    assert store.keyword_search("10 20 5", 10) == []
