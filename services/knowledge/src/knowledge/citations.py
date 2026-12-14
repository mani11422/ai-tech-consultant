import re
from collections.abc import Sequence
from dataclasses import dataclass

MARKER = re.compile(r"\[(\d+)\]")


@dataclass(frozen=True)
class Cited:
    answer: str
    blocks: list[int]


def map_citations(answer: str, cited_ids: Sequence[int], block_count: int) -> Cited:
    """Renumber the model's [n] markers to the order sources are listed; drop unknown ones.

    Blocks are numbered 1..block_count in the prompt. A source is listed when the answer text
    marks it or cited_ids names it; text markers set the order because readers follow them.
    """
    valid = range(1, block_count + 1)
    order: list[int] = []
    for match in MARKER.finditer(answer):
        number = int(match[1])
        if number in valid and number not in order:
            order.append(number)
    order.extend(n for n in dict.fromkeys(cited_ids) if n in valid and n not in order)
    renumber = {block: position for position, block in enumerate(order, start=1)}

    def replace(match: re.Match[str]) -> str:
        number = int(match[1])
        return f"[{renumber[number]}]" if number in renumber else ""

    text = re.sub(r"[ \t]+([.,;:])", r"\1", MARKER.sub(replace, answer))
    return Cited(answer=text.strip(), blocks=order)
