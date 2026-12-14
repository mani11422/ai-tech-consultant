"""Help-center article HTML to markdown, keeping structure and the context around each image."""

import hashlib
import re
from dataclasses import dataclass
from urllib.parse import urljoin

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

from knowledge.errors import ArticleParseError

HEADINGS = {"h1": 1, "h2": 2, "h3": 3, "h4": 4, "h5": 5, "h6": 6}
BLOCKS = {
    *HEADINGS,
    "p",
    "ul",
    "ol",
    "table",
    "pre",
    "blockquote",
    "hr",
    "div",
    "section",
    "article",
    "figure",
}
DROPPED = {"script", "style", "noscript", "iframe", "form", "button", "svg"}
# Images are placed as tokens while converting, then resolved once the full text exists,
# because their context includes text that follows them.
IMAGE_TOKEN = re.compile(r"\x00IMG(\d+)\x00")


@dataclass(frozen=True)
class ArticleImage:
    position: int
    url: str
    alt: str
    heading: str
    text_before: str
    text_after: str


@dataclass(frozen=True)
class ParsedArticle:
    article_id: str
    title: str
    body_md: str
    images: tuple[ArticleImage, ...]

    @property
    def content_hash(self) -> str:
        return hashlib.sha256(f"{self.title}\n{self.body_md}".encode()).hexdigest()


@dataclass(frozen=True)
class _ImageRef:
    url: str
    alt: str
    heading: str


def parse_article(html: str, url: str, article_id: str, context_chars: int) -> ParsedArticle:
    soup = BeautifulSoup(html, "html.parser")
    body = soup.find("article", id="article-body")
    if not isinstance(body, Tag):
        raise ArticleParseError(f"{url}: no article body")
    title_tag = body.find("h1")
    title = _collapse(title_tag.get_text()) if isinstance(title_tag, Tag) else ""
    if not title:
        raise ArticleParseError(f"{url}: article has no title")
    title_tag.decompose()  # type: ignore[union-attr]
    for noise in body.select("p.the-article-link"):
        noise.decompose()
    for node in body.find_all(string=lambda s: isinstance(s, Comment)):
        node.extract()

    converter = _Converter(base_url=url, title=title)
    markdown = re.sub(r"\n{3,}", "\n\n", converter.blocks(body)).strip()
    images = tuple(_resolve_images(markdown, converter.images, context_chars))
    body_md = IMAGE_TOKEN.sub(lambda m: _image_markdown(converter.images[int(m[1])]), markdown)
    return ParsedArticle(article_id=article_id, title=title, body_md=body_md, images=images)


class _Converter:
    def __init__(self, base_url: str, title: str) -> None:
        self._base_url = base_url
        self._heading = title
        self.images: list[_ImageRef] = []

    def blocks(self, node: Tag) -> str:
        parts: list[str] = []
        inline: list[str] = []

        def flush() -> None:
            text = _clean_paragraph("".join(inline))
            if text:
                parts.append(text)
            inline.clear()

        for child in node.children:
            if isinstance(child, Tag) and child.name in DROPPED:
                continue
            if isinstance(child, Tag) and child.name in BLOCKS:
                flush()
                rendered = self._block(child)
                if rendered.strip():
                    parts.append(rendered)
            else:
                inline.append(self._inline(child))
        flush()
        return "\n\n".join(parts)

    def _block(self, tag: Tag) -> str:
        name = tag.name
        if name in HEADINGS:
            text = _collapse(tag.get_text().replace("\xa0", " "))
            if not text:
                return ""
            self._heading = text
            return f"{'#' * HEADINGS[name]} {text}"
        if name == "p":
            return _clean_paragraph(self._inline_children(tag))
        if name in ("ul", "ol"):
            return self._list(tag)
        if name == "table":
            return self._table(tag)
        if name == "pre":
            return f"```\n{tag.get_text().strip(chr(10))}\n```"
        if name == "blockquote":
            return "\n".join(f"> {line}" for line in self.blocks(tag).split("\n"))
        if name == "hr":
            return "---"
        return self.blocks(tag)

    def _list(self, tag: Tag) -> str:
        ordered = tag.name == "ol"
        number = _int_or(tag.get("start"), 1)
        lines: list[str] = []
        for item in tag.find_all("li", recursive=False):
            marker = f"{number}." if ordered else "-"
            number += 1
            content = [line for line in self.blocks(item).split("\n") if line.strip()]
            if not content:
                continue
            indent = " " * (len(marker) + 1)
            lines.append(f"{marker} {content[0]}")
            lines.extend(f"{indent}{line}" for line in content[1:])
        return "\n".join(lines)

    def _table(self, tag: Tag) -> str:
        rows = [
            [self._cell(cell) for cell in row.find_all(["th", "td"], recursive=False)]
            for row in tag.find_all("tr")
        ]
        rows = [row for row in rows if any(row)]
        if not rows:
            return ""
        width = max(len(row) for row in rows)
        rows = [row + [""] * (width - len(row)) for row in rows]
        header, *body = rows
        lines = [_table_row(header), _table_row(["---"] * width)]
        lines.extend(_table_row(row) for row in body)
        return "\n".join(lines)

    def _cell(self, cell: Tag) -> str:
        return " ".join(self.blocks(cell).split()).replace("|", "\\|")

    def _inline_children(self, tag: Tag) -> str:
        return "".join(self._inline(child) for child in tag.children)

    def _inline(self, node: object) -> str:
        if isinstance(node, NavigableString):
            return re.sub(r"\s+", " ", str(node).replace("\xa0", " "))
        if not isinstance(node, Tag) or node.name in DROPPED:
            return ""
        name = node.name
        if name == "br":
            return "\n"
        if name == "img":
            return self._image(node)
        if name in BLOCKS:
            return f"\n{self._block(node)}\n"
        inner = self._inline_children(node)
        if name in ("strong", "b"):
            return _wrap(inner, "**")
        if name in ("em", "i"):
            return _wrap(inner, "*")
        if name == "code":
            return _wrap(inner, "`")
        if name == "a":
            return self._link(node, inner)
        return inner

    def _link(self, tag: Tag, inner: str) -> str:
        text = inner.strip()
        href = str(tag.get("href") or "").strip()
        if not text or not href or href.startswith(("javascript:", "#")):
            return inner
        return f"[{text}]({urljoin(self._base_url, href)})"

    def _image(self, tag: Tag) -> str:
        src = str(tag.get("src") or tag.get("data-src") or "").strip()
        url = urljoin(self._base_url, src)
        if not url.startswith(("http://", "https://")):
            return ""
        alt = _collapse(str(tag.get("alt") or ""))
        self.images.append(_ImageRef(url=url, alt=alt, heading=self._heading))
        return f"\x00IMG{len(self.images) - 1}\x00"


def _resolve_images(markdown: str, refs: list[_ImageRef], context_chars: int) -> list[ArticleImage]:
    images = []
    for match in IMAGE_TOKEN.finditer(markdown):
        ref = refs[int(match[1])]
        images.append(
            ArticleImage(
                position=len(images),
                url=ref.url,
                alt=ref.alt,
                heading=ref.heading,
                text_before=_tail_words(_plain(markdown[: match.start()]), context_chars),
                text_after=_head_words(_plain(markdown[match.end() :]), context_chars),
            )
        )
    return images


def _plain(markdown: str) -> str:
    text = IMAGE_TOKEN.sub(" ", markdown)
    text = re.sub(r"^\|(\s*-{3,}\s*\|)+\s*$", "", text, flags=re.MULTILINE)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"^\s*(#+|>|-|\d+\.)\s+", "", text, flags=re.MULTILINE)
    text = re.sub(r"[*`|]|^-{3,}$", "", text, flags=re.MULTILINE)
    return _collapse(text)


def _tail_words(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    cut = text[-limit:]
    return cut.split(" ", 1)[1] if " " in cut else cut


def _head_words(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    cut = text[:limit]
    return cut.rsplit(" ", 1)[0] if " " in cut else cut


def _image_markdown(ref: _ImageRef) -> str:
    return f"![{ref.alt}]({ref.url})"


def _clean_paragraph(text: str) -> str:
    lines = (" ".join(line.split()) for line in text.split("\n"))
    return "\n".join(line for line in lines if line)


def _wrap(inner: str, mark: str) -> str:
    text = inner.strip()
    # Emphasis around nothing, or around images only, is noise in markdown.
    if not IMAGE_TOKEN.sub("", text).strip():
        return inner
    lead = " " if inner[:1].isspace() else ""
    trail = " " if inner[-1:].isspace() else ""
    return f"{lead}{mark}{text}{mark}{trail}"


def _table_row(cells: list[str]) -> str:
    return "| " + " | ".join(cells) + " |"


def _collapse(text: str) -> str:
    return " ".join(text.split())


def _int_or(value: object, default: int) -> int:
    try:
        return int(str(value))
    except ValueError:
        return default
