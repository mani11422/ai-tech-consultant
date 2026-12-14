"""robots.txt rules per RFC 9309, including the * and $ wildcards urllib.robotparser ignores."""

import re
from dataclasses import dataclass
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Rule:
    allow: bool
    pattern: str

    def matches(self, path: str) -> bool:
        return _compile(self.pattern).match(path) is not None


@dataclass(frozen=True)
class RobotsPolicy:
    rules: tuple[Rule, ...]
    crawl_delay_seconds: float | None = None

    @classmethod
    def allow_all(cls) -> "RobotsPolicy":
        return cls(rules=())

    @classmethod
    def parse(cls, text: str, user_agent: str) -> "RobotsPolicy":
        token = user_agent.split("/", 1)[0].strip().lower()
        groups = _groups(text)
        own = [g for agents, g in groups if any(a != "*" and a in token for a in agents)]
        chosen = own or [g for agents, g in groups if "*" in agents]
        rules: list[Rule] = []
        delay: float | None = None
        for group in chosen:
            for key, value in group:
                if key in ("allow", "disallow") and value:
                    rules.append(Rule(allow=key == "allow", pattern=value))
                elif key == "crawl-delay":
                    delay = _float_or_none(value)
        return cls(rules=tuple(rules), crawl_delay_seconds=delay)

    def allows(self, url: str) -> bool:
        parts = urlsplit(url)
        path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
        matching = [rule for rule in self.rules if rule.matches(path)]
        if not matching:
            return True
        # Longest pattern wins; on a tie, allow wins.
        best = max(matching, key=lambda rule: (len(rule.pattern), rule.allow))
        return best.allow


Group = list[tuple[str, str]]


def _groups(text: str) -> list[tuple[list[str], Group]]:
    groups: list[tuple[list[str], Group]] = []
    agents: list[str] = []
    lines: Group = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, value = (part.strip() for part in line.split(":", 1))
        key = key.lower()
        if key == "user-agent":
            if lines:
                groups.append((agents, lines))
                agents, lines = [], []
            agents.append(value.lower())
        elif agents:
            lines.append((key, value))
    if agents:
        groups.append((agents, lines))
    return groups


def _compile(pattern: str) -> re.Pattern[str]:
    anchored = pattern.endswith("$")
    body = pattern[:-1] if anchored else pattern
    regex = ".*".join(re.escape(piece) for piece in body.split("*"))
    return re.compile(regex + ("$" if anchored else ""))


def _float_or_none(value: str) -> float | None:
    try:
        return float(value)
    except ValueError:
        return None
