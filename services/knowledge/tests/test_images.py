from pathlib import Path

import httpx
import pytest

from knowledge.index.images import ImageDescriber, prioritise
from knowledge.index.indexer import Indexer
from knowledge.index.retriever import Retriever, SearchMode
from knowledge.index.source import IngestSource
from knowledge.index.store import IndexStore
from knowledge.ingest.crawler import RequestPacer
from knowledge.llm.client import LLMClient, create_llm_client
from knowledge.llm.ledger import Ledger
from knowledge.llm.pricing import ModelPrice, Pricing, Usage
from knowledge.llm.prompts import Prompt
from knowledge.llm.provider import ProviderRequest, ProviderResponse
from knowledge.settings import Settings
from tests.index_support import FakeEmbedder, IngestFixture, index_settings, make_indexer

PROMPT = Prompt(name="describe_image", version=1, text="Describe. Call the submit tool.")
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
SHOT_A = "https://cdn.example.com/a.png"
SHOT_B = "https://cdn.example.com/b.png"
SHOT_C = "https://cdn.example.com/c.png"


class DescribingProvider:
    name = "anthropic"

    def __init__(self) -> None:
        self.calls = 0

    async def call(self, request: ProviderRequest) -> ProviderResponse:
        self.calls += 1
        return ProviderResponse(
            tool_input={
                "summary": "The Design Settings page with a Header Logo upload field.",
                "ui_labels": ["Design Settings", "Save Changes"],
                "fields_or_settings": ["Header Logo"],
                "steps_shown": [],
                "uncertain": False,
                "uncertainty_note": "",
            },
            stop_reason="tool_use",
            usage=Usage(input_tokens=1500, output_tokens=120),
        )


def serve_png(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, content=PNG, headers={"content-type": "image/png"})


def refuse_network(request: httpx.Request) -> httpx.Response:
    raise AssertionError(f"stub mode must not download {request.url}")


@pytest.fixture
def ingest(tmp_path: Path) -> IngestFixture:
    fixture = IngestFixture(tmp_path / "ingest.sqlite")
    steps = "\n".join(f"{n}. Click Settings and select option {n}." for n in range(1, 6))
    fixture.add("101", "Logo", f"## Change the logo\n\n{steps}\n\n![](x)")
    fixture.add("102", "About", "## About\n\nA plain page with one picture.")
    fixture.add_image("101", 0, SHOT_A, "Change the logo")
    fixture.add_image("101", 1, SHOT_B, "Change the logo")
    fixture.add_image("102", 0, SHOT_C, "About")
    return fixture


async def describe(
    settings: Settings, llm: LLMClient, handler: object, limit: int | None = None
) -> tuple[object, IndexStore, Indexer]:
    indexer, store = make_indexer(settings, FakeEmbedder())
    indexer.run()
    source = IngestSource(settings.ingest_db_path)
    candidates = prioritise(source.active_articles(), source.images())
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:  # type: ignore[arg-type]
        describer = ImageDescriber(
            settings, store, llm, PROMPT, http, RequestPacer(0.0), indexer.add_image_chunk
        )
        report = await describer.run(candidates, limit)
    return report, store, indexer


def anthropic_client(settings: Settings, provider: DescribingProvider) -> LLMClient:
    pricing = Pricing({settings.llm_model_fast: ModelPrice(0.1, 0.5, 0.01, 0.125)})
    return LLMClient(settings, provider, Ledger(settings.llm_ledger_path), pricing)


def test_articles_with_more_steps_and_settings_come_first(ingest: IngestFixture) -> None:
    source = IngestSource(ingest.path)
    candidates = prioritise(source.active_articles(), source.images())

    assert [c.image.url for c in candidates] == [SHOT_A, SHOT_B, SHOT_C]


async def test_stub_writes_no_image_chunks_and_reports_pending(
    tmp_path: Path, ingest: IngestFixture
) -> None:
    settings = index_settings(tmp_path)
    report, store, _ = await describe(settings, create_llm_client(settings), refuse_network)

    assert report.provider == "stub"  # type: ignore[attr-defined]
    assert report.pending == 3  # type: ignore[attr-defined]
    assert store.counts()["image_chunks"] == 0
    assert store.counts()["image_descriptions"] == 0


async def test_identical_images_are_described_once_and_indexed(
    tmp_path: Path, ingest: IngestFixture
) -> None:
    settings = index_settings(tmp_path)
    provider = DescribingProvider()
    report, store, indexer = await describe(
        settings, anthropic_client(settings, provider), serve_png
    )

    assert provider.calls == 1
    assert (report.described, report.reused) == (1, 2)  # type: ignore[attr-defined]
    assert store.counts()["image_chunks"] == 3
    hits = Retriever(store, FakeEmbedder(), settings).search("Header Logo", SearchMode.KEYWORD, 5)
    assert hits[0].chunk.kind == "image"
    assert hits[0].chunk.image_refs[0] in {SHOT_A, SHOT_B, SHOT_C}

    ingest.add("101", "Logo", "## Change the logo\n\nUpload a logo. ![](x)")
    indexer.run()
    assert store.counts()["image_chunks"] == 3


async def test_cap_limits_how_many_images_are_described(
    tmp_path: Path, ingest: IngestFixture
) -> None:
    settings = index_settings(tmp_path, max_image_descriptions=1)
    provider = DescribingProvider()
    report, store, _ = await describe(settings, anthropic_client(settings, provider), serve_png)

    assert report.described == 1  # type: ignore[attr-defined]
    assert store.counts()["image_chunks"] == 1
