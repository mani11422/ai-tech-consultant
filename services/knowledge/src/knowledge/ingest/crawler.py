import asyncio
import random
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx
import structlog

from knowledge.errors import ArticleParseError
from knowledge.ingest.articles import ArticleStore
from knowledge.ingest.manifest import Manifest, PendingPage
from knowledge.ingest.parser import parse_article
from knowledge.ingest.robots import RobotsPolicy
from knowledge.settings import Settings

PERMANENT_STATUSES = frozenset({404, 410})
RETRYABLE_STATUSES = frozenset({429}) | frozenset(range(500, 600))

Sleep = Callable[[float], Awaitable[None]]
Clock = Callable[[], float]
log = structlog.get_logger()


class FetchFailed(Exception):
    def __init__(self, reason: str, attempts: int) -> None:
        super().__init__(reason)
        self.reason = reason
        self.attempts = attempts


@dataclass(frozen=True)
class Fetched:
    body: bytes
    text: str
    attempts: int


@dataclass
class CrawlStats:
    fetched: int = 0
    stored: int = 0
    same_content: int = 0
    failed: int = 0


class RequestPacer:
    """Spaces request starts by a fixed interval across all workers."""

    def __init__(
        self, interval: float, sleep: Sleep = asyncio.sleep, clock: Clock = time.monotonic
    ) -> None:
        self._interval = interval
        self._sleep = sleep
        self._clock = clock
        self._next_start = 0.0
        self._lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self._lock:
            now = self._clock()
            if self._next_start > now:
                await self._sleep(self._next_start - now)
            self._next_start = max(now, self._next_start) + self._interval


class Fetcher:
    def __init__(
        self,
        client: httpx.AsyncClient,
        settings: Settings,
        pacer: RequestPacer,
        sleep: Sleep = asyncio.sleep,
    ) -> None:
        self._client = client
        self._settings = settings
        self._pacer = pacer
        self._sleep = sleep

    async def get(self, url: str) -> Fetched:
        max_attempts = self._settings.crawl_max_attempts
        for attempt in range(1, max_attempts + 1):
            await self._pacer.wait()
            retry_after: float | None = None
            try:
                response = await self._client.get(url)
            except httpx.TimeoutException:
                reason = "timeout"
            except httpx.TransportError as exc:
                reason = f"transport error: {type(exc).__name__}"
            else:
                if response.status_code == 200:
                    return Fetched(body=response.content, text=response.text, attempts=attempt)
                reason = f"http {response.status_code}"
                if response.status_code not in RETRYABLE_STATUSES:
                    raise FetchFailed(reason, attempt)
                retry_after = _retry_after_seconds(response)

            if attempt == max_attempts:
                raise FetchFailed(reason, attempt)
            delay = self._backoff(attempt, retry_after)
            log.info("fetch_retry", url=url, attempt=attempt, reason=reason, delay=round(delay, 2))
            await self._sleep(delay)
        raise AssertionError("unreachable: loop always returns or raises")

    def _backoff(self, attempt: int, retry_after: float | None) -> float:
        cap = self._settings.crawl_backoff_max_seconds
        if retry_after is not None:
            return min(retry_after, cap)
        base = self._settings.crawl_backoff_base_seconds * 2 ** (attempt - 1)
        return min(base, cap) * random.uniform(0.5, 1.0)


class Crawler:
    def __init__(
        self,
        fetcher: Fetcher,
        settings: Settings,
        robots: RobotsPolicy,
        manifest: Manifest,
        articles: ArticleStore,
    ) -> None:
        self._fetcher = fetcher
        self._settings = settings
        self._robots = robots
        self._manifest = manifest
        self._articles = articles
        self.stats = CrawlStats()

    async def run(self, pages: list[PendingPage]) -> CrawlStats:
        queue: asyncio.Queue[PendingPage] = asyncio.Queue()
        for page in pages:
            queue.put_nowait(page)
        workers = min(self._settings.crawl_concurrency, len(pages))
        async with asyncio.TaskGroup() as group:
            for _ in range(workers):
                group.create_task(self._worker(queue))
        return self.stats

    async def _worker(self, queue: asyncio.Queue[PendingPage]) -> None:
        while not queue.empty():
            page = queue.get_nowait()
            # One bad page must never end the run; its error is recorded on the page instead.
            try:
                await self._process(page)
            except Exception as exc:
                self._fail(page, f"unexpected {type(exc).__name__}: {exc}", attempts=1)

    async def _process(self, page: PendingPage) -> None:
        if not self._robots.allows(page.url):
            self._fail(page, "disallowed by robots.txt", attempts=0)
            return
        try:
            fetched = await self._fetcher.get(page.url)
        except FetchFailed as exc:
            self._fail(page, exc.reason, exc.attempts)
            return
        self.stats.fetched += 1

        try:
            article = parse_article(
                fetched.text, page.url, page.article_id, self._settings.image_context_chars
            )
        except ArticleParseError as exc:
            self._fail(page, str(exc), fetched.attempts)
            return

        now = datetime.now(UTC)
        if article.content_hash == page.content_hash:
            self.stats.same_content += 1
        else:
            self._articles.save(article, page.url, now)
            self.stats.stored += 1
        self._manifest.record_success(page.url, article.content_hash, fetched.attempts, now)
        log.debug("page_done", url=page.url, images=len(article.images))

    def _fail(self, page: PendingPage, reason: str, attempts: int) -> None:
        self.stats.failed += 1
        self._manifest.record_failure(page.url, reason, attempts, datetime.now(UTC))
        log.warning("page_failed", url=page.url, reason=reason)


def _retry_after_seconds(response: httpx.Response) -> float | None:
    value = response.headers.get("retry-after")
    if value is None:
        return None
    try:
        return max(float(value), 0.0)
    except ValueError:
        return None
