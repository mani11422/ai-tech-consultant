"""Split articles into retrieval chunks.

Two strategies share one interface so evals can compare them: "sections" follows the article's
headings and keeps steps, lead-ins and tables intact; "fixed" cuts plain token windows.
Token counts are estimated (about four characters per token), which is close enough for sizing
chunks well under the embedding model's 512-token input.
"""

import hashlib
import itertools
import math
import re
from dataclasses import dataclass, field
from typing import Literal, Protocol

from knowledge.settings import Settings

CHARS_PER_TOKEN = 4
HEADING = re.compile(r"^(#{1,6})\s+(.+)$")
IMAGE_MARKDOWN = re.compile(r"!\[([^\]]*)\]\(([^)\s]+)\)")
IMAGE_PLACEHOLDER = re.compile(r"\[image (\d+)\]")
LIST_ITEM = re.compile(r"^(\d+\.|-)\s")
ORDERED_ITEM = re.compile(r"^\d+\.\s")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+")

ChunkKind = Literal["text", "image"]


@dataclass(frozen=True)
class SourceArticle:
    article_id: str
    url: str
    title: str
    body_md: str
    content_hash: str


@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    article_id: str
    title: str
    url: str
    section_path: tuple[str, ...]
    image_refs: tuple[str, ...]
    text: str
    kind: ChunkKind = "text"
    content_hash: str = field(init=False)

    def __post_init__(self) -> None:
        object.__setattr__(self, "content_hash", _sha256(self.search_text))

    @property
    def search_text(self) -> str:
        """What gets embedded and keyword-indexed: the text with its title and section path."""
        heading = " > ".join((self.title, *self.section_path))
        return f"{heading}\n\n{self.text}"


class Chunker(Protocol):
    def chunk(self, article: SourceArticle) -> list[Chunk]: ...


def estimate_tokens(text: str) -> int:
    return math.ceil(len(text) / CHARS_PER_TOKEN)


def chunk_id(article_id: str, path_key: str, index: int) -> str:
    return _sha256(f"{article_id}\x1f{path_key}\x1f{index}")[:24]


def create_chunker(settings: Settings) -> Chunker:
    if settings.chunk_strategy == "fixed":
        return FixedChunker(settings.fixed_chunk_tokens)
    return SectionChunker(
        min_tokens=settings.chunk_min_tokens,
        max_tokens=settings.chunk_max_tokens,
        overlap_tokens=settings.chunk_overlap_tokens,
        lead_in_max_tokens=settings.chunk_lead_in_max_tokens,
    )


@dataclass(frozen=True)
class _Section:
    path: tuple[str, ...]
    blocks: list[str]

    @property
    def text(self) -> str:
        return "\n\n".join(self.blocks)


@dataclass
class _Piece:
    path: tuple[str, ...]
    text: str
    from_long_section: bool


class SectionChunker:
    def __init__(
        self, min_tokens: int, max_tokens: int, overlap_tokens: int, lead_in_max_tokens: int
    ) -> None:
        self._min = min_tokens
        self._max = max_tokens
        self._overlap = overlap_tokens
        self._lead_in_max = lead_in_max_tokens

    def chunk(self, article: SourceArticle) -> list[Chunk]:
        body, images = _replace_images(article.body_md)
        pieces: list[_Piece] = []
        for section in _sections(body):
            if estimate_tokens(section.text) <= self._max:
                pieces.append(_Piece(section.path, section.text, from_long_section=False))
            else:
                pieces.extend(
                    _Piece(section.path, text, from_long_section=True)
                    for text in self._split_long(section)
                )
        return _to_chunks(article, self._merge_small(pieces), images)

    def _split_long(self, section: _Section) -> list[str]:
        budget = self._max - self._overlap
        parts = [p for unit in self._units(section.blocks) for p in _fit(unit, budget)]
        packed = _pack(parts, budget, "\n\n")
        with_overlap = [packed[0]]
        for previous, current in itertools.pairwise(packed):
            with_overlap.append(f"{_tail(previous, self._overlap)}\n\n{current}")
        return with_overlap

    def _units(self, blocks: list[str]) -> list[str]:
        """Blocks that must stay together: a heading with what follows, a lead-in with its list."""
        units: list[str] = []
        carry: str | None = None
        for index, block in enumerate(blocks):
            if carry is not None:
                block = f"{carry}\n\n{block}"
                carry = None
            following = blocks[index + 1] if index + 1 < len(blocks) else None
            if following is not None and self._leads_into(block, following):
                carry = block
                continue
            units.append(block)
        if carry is not None:
            units.append(carry)
        return units

    def _leads_into(self, block: str, following: str) -> bool:
        if _is_heading(block):
            return True
        if not (_is_ordered_list(following) or _is_table(following)):
            return False
        return block.rstrip().endswith(":") or estimate_tokens(block) <= self._lead_in_max

    def _merge_small(self, pieces: list[_Piece]) -> list[_Piece]:
        merged: list[_Piece] = []
        for piece in pieces:
            last = merged[-1] if merged else None
            if (
                last is not None
                and not last.from_long_section
                and not piece.from_long_section
                and estimate_tokens(last.text) < self._min
                and estimate_tokens(f"{last.text}\n\n{piece.text}") <= self._max
            ):
                last.text = f"{last.text}\n\n{piece.text}"
                continue
            merged.append(_Piece(piece.path, piece.text, piece.from_long_section))
        return merged


class FixedChunker:
    def __init__(self, tokens: int) -> None:
        self._tokens = tokens

    def chunk(self, article: SourceArticle) -> list[Chunk]:
        body, images = _replace_images(article.body_md)
        words = body.split()
        pieces = _pack(words, self._tokens, " ")
        return _to_chunks(article, [_Piece((), text, False) for text in pieces], images)


def _to_chunks(article: SourceArticle, pieces: list[_Piece], images: dict[int, str]) -> list[Chunk]:
    chunks: list[Chunk] = []
    per_path: dict[tuple[str, ...], int] = {}
    for piece in pieces:
        index = per_path.get(piece.path, 0)
        per_path[piece.path] = index + 1
        refs = tuple(
            images[int(n)] for n in IMAGE_PLACEHOLDER.findall(piece.text) if int(n) in images
        )
        chunks.append(
            Chunk(
                chunk_id=chunk_id(article.article_id, " > ".join(piece.path), index),
                article_id=article.article_id,
                title=article.title,
                url=article.url,
                section_path=piece.path,
                image_refs=tuple(dict.fromkeys(refs)),
                text=piece.text,
            )
        )
    return chunks


def _replace_images(markdown: str) -> tuple[str, dict[int, str]]:
    """Swap image markdown for short placeholders; long CDN URLs only add noise to search."""
    images: dict[int, str] = {}

    def placeholder(match: re.Match[str]) -> str:
        number = len(images)
        images[number] = match[2]
        return f"[image {number}]"

    return IMAGE_MARKDOWN.sub(placeholder, markdown), images


def _sections(markdown: str) -> list[_Section]:
    sections: list[_Section] = []
    stack: list[tuple[int, str]] = []
    current = _Section((), [])
    for block in _blocks(markdown):
        match = HEADING.match(block) if _is_heading(block) else None
        if match is None:
            current.blocks.append(block)
            continue
        if current.blocks:
            sections.append(current)
        level = len(match[1])
        while stack and stack[-1][0] >= level:
            stack.pop()
        stack.append((level, match[2].strip()))
        current = _Section(tuple(text for _, text in stack), [block])
    if current.blocks:
        sections.append(current)
    return sections


def _blocks(markdown: str) -> list[str]:
    blocks: list[str] = []
    lines: list[str] = []
    in_fence = False
    for line in markdown.split("\n"):
        if line.startswith("```"):
            in_fence = not in_fence
        if not line.strip() and not in_fence:
            if lines:
                blocks.append("\n".join(lines))
                lines = []
            continue
        lines.append(line)
    if lines:
        blocks.append("\n".join(lines))
    return blocks


def _fit(unit: str, budget: int) -> list[str]:
    """Split one unit into parts that each fit the budget, by its natural boundaries."""
    if estimate_tokens(unit) <= budget:
        return [unit]
    lines = unit.split("\n")
    table_start = next((i for i, line in enumerate(lines) if line.startswith("|")), None)
    if table_start is not None and len(lines) > table_start + 2:
        lead = "\n".join(lines[:table_start]).strip()
        header = "\n".join(lines[table_start : table_start + 2])
        rows = lines[table_start + 2 :]
        groups = _pack(rows, budget - estimate_tokens(header) - estimate_tokens(lead), "\n")
        parts = [f"{header}\n{group}" for group in groups]
        if lead:
            parts[0] = f"{lead}\n\n{parts[0]}"
        return parts
    items = _list_items(lines)
    if len(items) > 1:
        return [p for group in _pack(items, budget, "\n") for p in _fit(group, budget)]
    sentences = SENTENCE_END.split(unit)
    if len(sentences) > 1:
        return [p for group in _pack(sentences, budget, " ") for p in _fit(group, budget)]
    return _pack(unit.split(), budget, " ")


def _list_items(lines: list[str]) -> list[str]:
    items: list[list[str]] = []
    for line in lines:
        if LIST_ITEM.match(line) or not items:
            items.append([line])
        else:
            items[-1].append(line)
    return ["\n".join(item) for item in items]


def _pack(parts: list[str], budget: int, separator: str) -> list[str]:
    packed: list[str] = []
    current: list[str] = []
    for part in parts:
        candidate = separator.join([*current, part])
        if current and estimate_tokens(candidate) > budget:
            packed.append(separator.join(current))
            current = [part]
        else:
            current.append(part)
    if current:
        packed.append(separator.join(current))
    return packed


def _tail(text: str, tokens: int) -> str:
    words = text.split()
    tail: list[str] = []
    for word in reversed(words):
        if estimate_tokens(" ".join([word, *tail])) > tokens:
            break
        tail.insert(0, word)
    return " ".join(tail)


def _is_heading(block: str) -> bool:
    return "\n" not in block and HEADING.match(block) is not None


def _is_ordered_list(block: str) -> bool:
    return ORDERED_ITEM.match(block.lstrip()) is not None


def _is_table(block: str) -> bool:
    return block.lstrip().startswith("|")


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()
