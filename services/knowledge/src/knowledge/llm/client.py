import asyncio
import random
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any

import anthropic
import structlog
from pydantic import BaseModel, ValidationError

from knowledge.errors import InvalidModelOutput, LLMUnavailable, ModelRefused, SpendCapReached
from knowledge.llm.anthropic_provider import AnthropicProvider
from knowledge.llm.ledger import CallRecord, Ledger
from knowledge.llm.pricing import Pricing, Usage
from knowledge.llm.prompts import Prompt
from knowledge.llm.provider import (
    ContentBlock,
    JsonSchema,
    Provider,
    ProviderRequest,
    ProviderResponse,
    ToolSpec,
    TransientProviderError,
)
from knowledge.llm.stub import StubProvider
from knowledge.settings import Settings

SERVICE = "knowledge"
TOOL_NAME = "submit"
log = structlog.get_logger()


class Tier(StrEnum):
    MAIN = "main"
    FAST = "fast"


@dataclass(frozen=True)
class Completion[T: BaseModel]:
    output: T
    record: CallRecord


Sleep = Callable[[float], Awaitable[None]]


class LLMClient:
    def __init__(
        self,
        settings: Settings,
        provider: Provider,
        ledger: Ledger,
        pricing: Pricing,
        sleep: Sleep = asyncio.sleep,
    ) -> None:
        self._settings = settings
        self._provider = provider
        self._ledger = ledger
        self._pricing = pricing
        self._sleep = sleep

    @property
    def provider_name(self) -> str:
        return self._provider.name

    async def structured[T: BaseModel](
        self,
        *,
        prompt: Prompt,
        tier: Tier,
        content: str | list[ContentBlock],
        schema: type[T],
        max_tokens: int,
    ) -> Completion[T]:
        self._check_spend_cap()
        request = ProviderRequest(
            model=self._model(tier),
            effort=self._effort(tier),
            system=prompt.text,
            tool=ToolSpec(
                name=TOOL_NAME,
                description=f"Submit the result for {prompt.name}.",
                input_schema=strict_schema(schema),
            ),
            content=[{"type": "text", "text": content}] if isinstance(content, str) else content,
            max_tokens=max_tokens,
            prompt_ref=prompt.ref,
        )

        attempts = self._settings.llm_max_attempts
        for attempt in range(1, attempts + 1):
            started = time.monotonic()
            try:
                response = await self._provider.call(request)
            except TransientProviderError as exc:
                self._record(request, attempt, "transient_error", Usage(), started, None)
                log.warning("llm_transient_error", prompt=prompt.ref, attempt=attempt, error=exc)
                if attempt == attempts:
                    raise LLMUnavailable(f"{prompt.ref}: {exc}") from exc
                await self._sleep(self._backoff(attempt))
                continue

            if response.stop_reason == "refusal":
                self._record(request, attempt, "refusal", response.usage, started, response)
                raise ModelRefused(f"{prompt.ref} was refused by the model")

            output = _parse(schema, response)
            if output is None:
                self._record(request, attempt, "invalid_output", response.usage, started, response)
                log.warning("llm_invalid_output", prompt=prompt.ref, attempt=attempt)
                if attempt < attempts:
                    await self._sleep(self._backoff(attempt))
                continue

            record = self._record(request, attempt, "ok", response.usage, started, response)
            return Completion(output=output, record=record)

        raise InvalidModelOutput(f"{prompt.ref}: no valid output after {attempts} attempts")

    def _check_spend_cap(self) -> None:
        if self._provider.name == "stub":
            return
        spent = self._ledger.spent_on(datetime.now(UTC))
        if spent >= self._settings.daily_llm_spend_cap_usd:
            raise SpendCapReached(
                f"daily LLM spend ${spent:.2f} reached cap "
                f"${self._settings.daily_llm_spend_cap_usd:.2f}"
            )

    def _record(
        self,
        request: ProviderRequest,
        attempt: int,
        outcome: str,
        usage: Usage,
        started: float,
        response: ProviderResponse | None,
    ) -> CallRecord:
        cost = (
            0.0 if self._provider.name == "stub" else self._pricing.cost_usd(request.model, usage)
        )
        record = CallRecord(
            ts=datetime.now(UTC).isoformat(),
            service=SERVICE,
            provider=self._provider.name,
            model=request.model,
            prompt=request.prompt_ref,
            attempt=attempt,
            outcome=outcome,
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            cache_read_tokens=usage.cache_read_tokens,
            cache_write_tokens=usage.cache_write_tokens,
            cost_usd=cost,
            latency_ms=round((time.monotonic() - started) * 1000),
            request_id=response.request_id if response else None,
        )
        self._ledger.record(record)
        log.info(
            "llm_call",
            prompt=record.prompt,
            model=record.model,
            outcome=outcome,
            attempt=attempt,
            input_tokens=record.input_tokens,
            output_tokens=record.output_tokens,
            cache_read_tokens=record.cache_read_tokens,
            cost_usd=round(cost, 6),
            latency_ms=record.latency_ms,
        )
        return record

    def _backoff(self, attempt: int) -> float:
        base = self._settings.llm_backoff_base_seconds * 2 ** (attempt - 1)
        return min(base, self._settings.llm_backoff_max_seconds) * random.uniform(0.5, 1.0)

    def _model(self, tier: Tier) -> str:
        if tier is Tier.MAIN:
            return self._settings.llm_model_main
        return self._settings.llm_model_fast

    def _effort(self, tier: Tier) -> str:
        if tier is Tier.MAIN:
            return self._settings.llm_effort_main
        return self._settings.llm_effort_fast


def _parse[T: BaseModel](schema: type[T], response: ProviderResponse) -> T | None:
    if response.stop_reason == "max_tokens" or response.tool_input is None:
        return None
    try:
        return schema.model_validate(response.tool_input)
    except ValidationError:
        return None


def strict_schema(model: type[BaseModel]) -> JsonSchema:
    """JSON schema with additionalProperties: false on every object, as strict tools require."""

    def close(node: Any) -> None:
        if isinstance(node, dict):
            if node.get("type") == "object":
                node["additionalProperties"] = False
            for value in node.values():
                close(value)
        elif isinstance(node, list):
            for item in node:
                close(item)

    schema = model.model_json_schema()
    close(schema)
    return schema


def create_llm_client(settings: Settings) -> LLMClient:
    provider: Provider
    if settings.llm_provider == "anthropic" and settings.anthropic_api_key is not None:
        provider = AnthropicProvider(
            anthropic.AsyncAnthropic(
                api_key=settings.anthropic_api_key.get_secret_value(),
                max_retries=0,  # retries happen in LLMClient so every attempt is recorded
                timeout=settings.llm_timeout_seconds,
            )
        )
    else:
        provider = StubProvider()
    return LLMClient(
        settings=settings,
        provider=provider,
        ledger=Ledger(settings.llm_ledger_path),
        pricing=Pricing.load(settings.pricing_path),
    )
