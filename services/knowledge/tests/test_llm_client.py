import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

import anthropic
import httpx2
import pytest
from pydantic import BaseModel, ConfigDict

from knowledge.errors import (
    InvalidModelOutput,
    LLMUnavailable,
    ModelRefused,
    SpendCapReached,
    UnpricedModel,
)
from knowledge.llm.anthropic_provider import AnthropicProvider
from knowledge.llm.client import LLMClient, Tier, create_llm_client
from knowledge.llm.ledger import CallRecord, Ledger
from knowledge.llm.pricing import ModelPrice, Pricing, Usage
from knowledge.llm.prompts import Prompt
from knowledge.llm.provider import ProviderRequest, ProviderResponse, TransientProviderError
from knowledge.settings import Settings

PROMPT = Prompt(name="classify_question", version=1, text="Classify. Call the submit tool.")
PRICING = Pricing({"claude-haiku-5-5": ModelPrice(1.0, 5.0, 0.1, 1.25)})


class Label(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["billing", "setup", "other"]
    reason: str
    confidence: float


class ScriptedProvider:
    name = "anthropic"

    def __init__(self, *steps: ProviderResponse | Exception) -> None:
        self._steps = list(steps)
        self.calls = 0

    async def call(self, request: ProviderRequest) -> ProviderResponse:
        self.calls += 1
        step = self._steps.pop(0)
        if isinstance(step, Exception):
            raise step
        return step


def valid() -> ProviderResponse:
    return ProviderResponse(
        tool_input={"category": "billing", "reason": "invoice", "confidence": 0.9},
        stop_reason="tool_use",
        usage=Usage(input_tokens=1000, output_tokens=100),
    )


async def no_sleep(_: float) -> None:
    return None


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(LLM_LEDGER_PATH=tmp_path / "ledger.sqlite", DAILY_LLM_SPEND_CAP_USD=2.0)


def client_with(settings: Settings, provider: ScriptedProvider) -> LLMClient:
    return LLMClient(settings, provider, Ledger(settings.llm_ledger_path), PRICING, no_sleep)


async def ask(client: LLMClient) -> Label:
    completion = await client.structured(
        prompt=PROMPT, tier=Tier.FAST, content="How do I pay?", schema=Label, max_tokens=256
    )
    return completion.output


async def test_stub_returns_schema_valid_marked_output(settings: Settings) -> None:
    client = create_llm_client(settings)

    completion = await client.structured(
        prompt=PROMPT, tier=Tier.FAST, content="anything", schema=Label, max_tokens=256
    )

    assert client.provider_name == "stub"
    assert completion.output.category == "billing"
    assert completion.output.reason.startswith("[stub]")
    assert completion.record.cost_usd == 0.0


async def test_stub_is_deterministic(settings: Settings) -> None:
    client = create_llm_client(settings)
    first = await ask(client)
    second = await ask(client)
    assert first == second


async def test_retries_transient_errors_then_succeeds(settings: Settings) -> None:
    provider = ScriptedProvider(
        TransientProviderError("429"), TransientProviderError("529"), valid()
    )

    label = await ask(client_with(settings, provider))

    assert label.category == "billing"
    assert provider.calls == 3


async def test_gives_up_after_max_attempts(settings: Settings) -> None:
    provider = ScriptedProvider(*(TransientProviderError("503") for _ in range(3)))

    with pytest.raises(LLMUnavailable):
        await ask(client_with(settings, provider))
    assert provider.calls == 3


async def test_retries_invalid_output(settings: Settings) -> None:
    missing_tool = ProviderResponse(tool_input=None, stop_reason="end_turn")
    wrong_shape = ProviderResponse(tool_input={"category": "nope"}, stop_reason="tool_use")
    provider = ScriptedProvider(missing_tool, wrong_shape, valid())

    assert (await ask(client_with(settings, provider))).category == "billing"


async def test_invalid_output_every_time_raises(settings: Settings) -> None:
    truncated = ProviderResponse(tool_input=None, stop_reason="max_tokens")
    provider = ScriptedProvider(truncated, truncated, truncated)

    with pytest.raises(InvalidModelOutput):
        await ask(client_with(settings, provider))


async def test_refusal_is_not_retried(settings: Settings) -> None:
    provider = ScriptedProvider(ProviderResponse(tool_input=None, stop_reason="refusal"))

    with pytest.raises(ModelRefused):
        await ask(client_with(settings, provider))
    assert provider.calls == 1


async def test_records_cost_for_every_attempt(settings: Settings) -> None:
    provider = ScriptedProvider(ProviderResponse(None, "end_turn", Usage(1000, 0)), valid())

    await ask(client_with(settings, provider))

    # 1000 input tokens at $1/M, then 1000 in + 100 out at $1/$5 per M.
    spent = Ledger(settings.llm_ledger_path).spent_on(datetime.now(UTC))
    assert spent == pytest.approx(0.001 + 0.0015)


async def test_refuses_to_call_when_daily_cap_is_reached(settings: Settings) -> None:
    Ledger(settings.llm_ledger_path).record(
        CallRecord(
            ts=datetime.now(UTC).isoformat(),
            service="inbox",
            provider="anthropic",
            model="claude-sonnet-5-5",
            prompt="draft_reply.v1",
            attempt=1,
            outcome="ok",
            input_tokens=0,
            output_tokens=0,
            cache_read_tokens=0,
            cache_write_tokens=0,
            cost_usd=2.0,
            latency_ms=0,
            request_id=None,
        )
    )
    provider = ScriptedProvider(valid())

    with pytest.raises(SpendCapReached):
        await ask(client_with(settings, provider))
    assert provider.calls == 0


def test_unpriced_model_is_refused() -> None:
    with pytest.raises(UnpricedModel):
        PRICING.cost_usd("claude-sonnet-5-5", Usage(10, 10))


def test_pricing_file_skips_incomplete_entries(tmp_path: Path) -> None:
    path = tmp_path / "pricing.json"
    path.write_text(
        json.dumps(
            {
                "models": {
                    "a": {"input": 1, "output": 2, "cache_read": 0.1, "cache_write": 1.25},
                    "b": {"input": None, "output": 2, "cache_read": 0.1, "cache_write": 1.25},
                }
            }
        )
    )
    pricing = Pricing.load(path)

    assert pricing.cost_usd("a", Usage(1_000_000, 0)) == 1.0
    with pytest.raises(UnpricedModel):
        pricing.cost_usd("b", Usage(1, 1))


async def test_anthropic_request_caches_system_and_uses_strict_tool(settings: Settings) -> None:
    sent: list[dict[str, object]] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        sent.append(json.loads(request.content))
        return httpx2.Response(
            200,
            json={
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "model": "claude-haiku-5-5",
                "content": [
                    {
                        "type": "tool_use",
                        "id": "toolu_1",
                        "name": "submit",
                        "input": {"category": "setup", "reason": "domain", "confidence": 0.7},
                    }
                ],
                "stop_reason": "tool_use",
                "stop_sequence": None,
                "usage": {
                    "input_tokens": 50,
                    "output_tokens": 20,
                    "cache_read_input_tokens": 600,
                    "cache_creation_input_tokens": 0,
                },
            },
        )

    sdk = anthropic.AsyncAnthropic(
        api_key="test",
        max_retries=0,
        http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handler)),
    )
    client = LLMClient(settings, AnthropicProvider(sdk), Ledger(settings.llm_ledger_path), PRICING)

    completion = await client.structured(
        prompt=PROMPT, tier=Tier.FAST, content="Set up a domain", schema=Label, max_tokens=256
    )

    body = sent[0]
    assert body["model"] == "claude-haiku-5-5"
    assert body["system"] == [
        {"type": "text", "text": PROMPT.text, "cache_control": {"type": "ephemeral"}}
    ]
    assert body["tool_choice"] == {"type": "auto"}
    assert body["output_config"] == {"effort": "low"}
    tool = body["tools"][0]  # type: ignore[index]
    assert tool["strict"] is True
    assert tool["input_schema"]["additionalProperties"] is False
    assert completion.output.category == "setup"
    assert completion.record.cache_read_tokens == 600


async def test_anthropic_rate_limit_is_retried(settings: Settings) -> None:
    calls = 0

    def handler(_: httpx2.Request) -> httpx2.Response:
        nonlocal calls
        calls += 1
        return httpx2.Response(429, json={"type": "error", "error": {"type": "rate_limit_error"}})

    sdk = anthropic.AsyncAnthropic(
        api_key="test",
        max_retries=0,
        http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handler)),
    )
    client = LLMClient(
        settings, AnthropicProvider(sdk), Ledger(settings.llm_ledger_path), PRICING, no_sleep
    )

    with pytest.raises(LLMUnavailable):
        await ask(client)
    assert calls == 3
