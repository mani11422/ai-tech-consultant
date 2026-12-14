import asyncio
from collections.abc import Awaitable, Callable
from typing import Literal

import httpx
from pydantic import BaseModel, ValidationError

from scoping.errors import KnowledgeUnavailable
from scoping.settings import Settings


class Source(BaseModel):
    title: str
    url: str


class KnowledgeAnswer(BaseModel):
    status: Literal["answered", "insufficient_evidence"]
    answer: str
    sources: list[Source]


class KnowledgeClient:
    def __init__(
        self,
        http: httpx.AsyncClient,
        settings: Settings,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._http = http
        self._settings = settings
        self._sleep = sleep

    async def query(self, question: str) -> KnowledgeAnswer:
        headers = {}
        if self._settings.demo_passcode is not None:
            headers["X-Demo-Passcode"] = self._settings.demo_passcode.get_secret_value()
        for attempt in range(1, self._settings.knowledge_max_attempts + 1):
            try:
                response = await self._http.post(
                    f"{self._settings.knowledge_url}/v1/query",
                    json={"question": question},
                    headers=headers,
                    timeout=self._settings.knowledge_timeout_seconds,
                )
                if response.status_code == 429 and attempt < self._settings.knowledge_max_attempts:
                    await self._sleep(self._settings.knowledge_rate_limit_wait_seconds)
                    continue
                response.raise_for_status()
                return KnowledgeAnswer.model_validate(response.json())
            except (httpx.HTTPError, ValueError, ValidationError) as exc:
                raise KnowledgeUnavailable(f"{type(exc).__name__}: {exc}") from exc
        raise KnowledgeUnavailable("rate limited on every attempt")
