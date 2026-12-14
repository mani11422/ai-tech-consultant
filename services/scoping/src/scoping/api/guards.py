import hmac
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request

from scoping.errors import PasscodeRequired, RateLimited
from scoping.settings import Settings


def require_passcode(settings: Settings) -> Callable[[Request], None]:
    def check(request: Request) -> None:
        if settings.demo_passcode is None:
            return
        given = request.headers.get("X-Demo-Passcode", "").encode()
        if not hmac.compare_digest(given, settings.demo_passcode.get_secret_value().encode()):
            raise PasscodeRequired("missing or wrong X-Demo-Passcode header")

    return check


def rate_limit(per_minute: int) -> Callable[[Request], None]:
    hits: dict[str, deque[float]] = {}

    def check(request: Request) -> None:
        now = time.monotonic()
        recent = hits.setdefault(request.client.host if request.client else "unknown", deque())
        while recent and now - recent[0] >= 60:
            recent.popleft()
        if len(recent) >= per_minute:
            raise RateLimited(f"more than {per_minute} pipeline runs a minute from this address")
        recent.append(now)

    return check
