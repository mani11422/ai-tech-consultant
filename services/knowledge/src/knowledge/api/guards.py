import hmac
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request

from knowledge.errors import PasscodeRequired, RateLimited
from knowledge.settings import Settings

PASSCODE_HEADER = "X-Demo-Passcode"
LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1"})


def require_passcode(settings: Settings) -> Callable[[Request], None]:
    def check(request: Request) -> None:
        if settings.demo_passcode is None:
            return
        given = request.headers.get(PASSCODE_HEADER, "")
        if not hmac.compare_digest(
            given.encode(), settings.demo_passcode.get_secret_value().encode()
        ):
            raise PasscodeRequired("missing or wrong X-Demo-Passcode header")

    return check


class RateLimiter:
    """Sliding one-minute window per client IP, in memory: one process, demo traffic."""

    def __init__(
        self, per_minute: int, trusted_hops: int, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._per_minute = per_minute
        self._trusted_hops = trusted_hops
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}

    def __call__(self, request: Request) -> None:
        if self.is_internal(request):
            return
        key = self.client_ip(request)
        now = self._clock()
        hits = self._hits.setdefault(key, deque())
        while hits and now - hits[0] >= 60:
            hits.popleft()
        if len(hits) >= self._per_minute:
            raise RateLimited(f"more than {self._per_minute} questions a minute from this address")
        hits.append(now)

    def is_internal(self, request: Request) -> bool:
        # Inbox and Scoping call directly; anything from outside arrives through a proxy,
        # which sets X-Forwarded-For.
        peer = request.client.host if request.client else None
        return peer in LOOPBACK_HOSTS and "x-forwarded-for" not in request.headers

    def client_ip(self, request: Request) -> str:
        peer = request.client.host if request.client else "unknown"
        if self._trusted_hops == 0:
            return peer
        # Each trusted proxy appends the address it saw; earlier entries are client-supplied.
        forwarded = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",")]
        forwarded = [p for p in forwarded if p]
        if len(forwarded) < self._trusted_hops:
            return peer
        return forwarded[-self._trusted_hops]
