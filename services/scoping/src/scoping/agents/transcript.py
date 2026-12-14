import math
import re
from dataclasses import dataclass
from difflib import SequenceMatcher

TURN = re.compile(r"^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*([^:\n]+):\s*(.*)$")
CHARS_PER_TOKEN = 4


@dataclass(frozen=True)
class Turn:
    timestamp: str | None
    speaker: str | None
    text: str

    def render(self) -> str:
        if self.timestamp is None:
            return self.text
        return f"[{self.timestamp}] {self.speaker}: {self.text}"


def parse_turns(transcript: str) -> list[Turn]:
    turns: list[Turn] = []
    for line in transcript.splitlines():
        line = line.strip()
        if not line or line == "---":
            continue
        match = TURN.match(line)
        if match:
            turns.append(Turn(match[1], match[2].strip(), match[3]))
        elif turns and turns[-1].timestamp is not None:
            last = turns[-1]
            turns[-1] = Turn(last.timestamp, last.speaker, f"{last.text} {line}")
        else:
            turns.append(Turn(None, None, line))
    return turns


def split_turns(turns: list[Turn], chunk_tokens: int, overlap_tokens: int) -> list[str]:
    """Chunks of whole turns, so speaker and timestamp stay with their words."""
    chunks: list[list[Turn]] = []
    current: list[Turn] = []
    for turn in turns:
        if current and _tokens([*current, turn]) > chunk_tokens:
            chunks.append(current)
            overlap: list[Turn] = []
            for previous in reversed(current):
                if _tokens([previous, *overlap]) > overlap_tokens:
                    break
                overlap.insert(0, previous)
            current = overlap
        current.append(turn)
    if current:
        chunks.append(current)
    return ["\n".join(t.render() for t in chunk) for chunk in chunks]


def find_quote(quote: str, turns: list[Turn], threshold: float) -> Turn | None:
    """The turn that contains the quote, allowing for small transcription differences."""
    wanted = _words(quote)
    if len(wanted) < 3:
        return None
    target = " ".join(wanted)
    best: tuple[float, Turn] | None = None
    for turn in turns:
        words = _words(turn.text)
        if f" {target} " in f" {' '.join(words)} ":
            return turn
        for start in range(max(len(words) - len(wanted), 0) + 1):
            window = " ".join(words[start : start + len(wanted)])
            matcher = SequenceMatcher(None, target, window, autojunk=False)
            if matcher.quick_ratio() < threshold:
                continue
            ratio = matcher.ratio()
            if ratio >= threshold and (best is None or ratio > best[0]):
                best = (ratio, turn)
    return best[1] if best else None


def _words(text: str) -> list[str]:
    return re.findall(r"\w+", text.lower())


def _tokens(turns: list[Turn]) -> int:
    return math.ceil(sum(len(t.render()) + 1 for t in turns) / CHARS_PER_TOKEN)
