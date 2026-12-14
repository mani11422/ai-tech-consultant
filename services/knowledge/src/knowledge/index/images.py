import base64
import hashlib
import re
from collections.abc import Callable
from dataclasses import dataclass

import httpx
import structlog
from pydantic import BaseModel, ConfigDict

from knowledge.errors import ImageFetchFailed, InvalidModelOutput, ModelRefused
from knowledge.index.chunker import Chunk, SourceArticle, chunk_id
from knowledge.index.source import SourceImage
from knowledge.index.store import IndexStore
from knowledge.ingest.crawler import RequestPacer
from knowledge.llm.client import LLMClient, Tier
from knowledge.llm.prompts import Prompt
from knowledge.settings import Settings

ORDERED_STEP = re.compile(r"^\s*\d+\.\s", re.MULTILINE)
# Words that mark an article as procedural or settings-heavy, which is what people ask about.
SETTINGS_TERMS = re.compile(
    r"\b(settings?|fields?|toggle|dropdown|click|select|enable|disable)\b|»", re.IGNORECASE
)
MEDIA_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp"}
log = structlog.get_logger()


class ImageDescription(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str
    ui_labels: list[str]
    fields_or_settings: list[str]
    steps_shown: list[str]
    uncertain: bool
    uncertainty_note: str


@dataclass(frozen=True)
class ImageCandidate:
    article: SourceArticle
    image: SourceImage
    priority: int


@dataclass
class DescribeReport:
    provider: str
    candidates: int
    cap: int
    already_described: int
    described: int = 0
    reused: int = 0
    failed: int = 0
    pending: int = 0

    def line(self) -> str:
        note = " (stub provider: nothing described, no image chunks written)"
        return (
            f"images provider={self.provider} candidates={self.candidates} cap={self.cap}"
            f" already_described={self.already_described} described={self.described}"
            f" reused={self.reused} failed={self.failed} pending={self.pending}"
            f"{note if self.provider == 'stub' else ''}"
        )


def article_priority(body_md: str) -> int:
    return 2 * len(ORDERED_STEP.findall(body_md)) + len(SETTINGS_TERMS.findall(body_md))


def prioritise(articles: list[SourceArticle], images: list[SourceImage]) -> list[ImageCandidate]:
    by_id = {a.article_id: a for a in articles}
    candidates = [
        ImageCandidate(by_id[i.article_id], i, article_priority(by_id[i.article_id].body_md))
        for i in images
        if i.article_id in by_id
    ]
    return sorted(candidates, key=lambda c: (-c.priority, c.article.article_id, c.image.position))


def image_chunk(article: SourceArticle, image: SourceImage, description_json: str) -> Chunk:
    description = ImageDescription.model_validate_json(description_json)
    lines = [f"Screenshot: {description.summary}"]
    if description.ui_labels:
        lines.append(f"Visible labels: {', '.join(description.ui_labels)}")
    if description.fields_or_settings:
        lines.append(f"Fields and settings: {', '.join(description.fields_or_settings)}")
    if description.steps_shown:
        steps = " ".join(f"{n}. {s}" for n, s in enumerate(description.steps_shown, start=1))
        lines.append(f"Steps shown: {steps}")
    if description.uncertain and description.uncertainty_note:
        lines.append(f"Unclear: {description.uncertainty_note}")
    return Chunk(
        chunk_id=chunk_id(article.article_id, f"image:{image.url}", 0),
        article_id=article.article_id,
        title=article.title,
        url=article.url,
        section_path=(image.heading,) if image.heading != article.title else (),
        image_refs=(image.url,),
        text="\n".join(lines),
        kind="image",
    )


@dataclass(frozen=True)
class DownloadedImage:
    data: bytes
    media_type: str

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.data).hexdigest()


class ImageDescriber:
    def __init__(
        self,
        settings: Settings,
        store: IndexStore,
        llm: LLMClient,
        prompt: Prompt,
        http: httpx.AsyncClient,
        pacer: RequestPacer,
        write_chunk: Callable[[Chunk], None],
    ) -> None:
        self._settings = settings
        self._store = store
        self._llm = llm
        self._prompt = prompt
        self._http = http
        self._pacer = pacer
        self._write_chunk = write_chunk

    async def run(self, candidates: list[ImageCandidate], limit: int | None) -> DescribeReport:
        described_urls = self._store.described_urls()
        cap = self._settings.max_image_descriptions
        budget = max(cap - self._store.counts()["image_descriptions"], 0)
        if limit is not None:
            budget = min(budget, limit)
        todo = [c for c in candidates if c.image.url not in described_urls][:budget]
        report = DescribeReport(
            provider=self._llm.provider_name,
            candidates=len(candidates),
            cap=cap,
            already_described=len(described_urls),
        )
        # Stub descriptions are placeholders; indexing them would put fake text in search results.
        if self._llm.provider_name == "stub":
            report.pending = len(todo)
            return report

        for candidate in todo:
            try:
                reused = await self._describe(candidate)
            except (ImageFetchFailed, InvalidModelOutput, ModelRefused) as exc:
                report.failed += 1
                log.warning("image_describe_failed", url=candidate.image.url, error=str(exc))
                continue
            if reused:
                report.reused += 1
            else:
                report.described += 1
        return report

    async def _describe(self, candidate: ImageCandidate) -> bool:
        image = await self._download(candidate.image.url)
        cached = self._store.description_for_hash(image.sha256)
        if cached is None:
            completion = await self._llm.structured(
                prompt=self._prompt,
                tier=Tier.FAST,
                content=[
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": image.media_type,
                            "data": base64.b64encode(image.data).decode(),
                        },
                    },
                    {"type": "text", "text": _context(candidate)},
                ],
                schema=ImageDescription,
                max_tokens=self._settings.image_description_max_tokens,
            )
            description = completion.output.model_dump_json()
            model = completion.record.model
        else:
            description, model = cached, "cache"
        self._store.save_description(
            candidate.image.url, image.sha256, description, model, self._prompt.ref
        )
        self._write_chunk(image_chunk(candidate.article, candidate.image, description))
        return cached is not None

    async def _download(self, url: str) -> DownloadedImage:
        await self._pacer.wait()
        try:
            response = await self._http.get(url)
        except httpx.HTTPError as exc:
            raise ImageFetchFailed(f"{url}: {type(exc).__name__}") from exc
        media_type = response.headers.get("content-type", "").split(";")[0].strip()
        if response.status_code != 200:
            raise ImageFetchFailed(f"{url}: http {response.status_code}")
        if media_type not in MEDIA_TYPES:
            raise ImageFetchFailed(f"{url}: unsupported media type {media_type!r}")
        if len(response.content) > self._settings.image_max_bytes:
            raise ImageFetchFailed(f"{url}: {len(response.content)} bytes is over the limit")
        return DownloadedImage(data=response.content, media_type=media_type)


def _context(candidate: ImageCandidate) -> str:
    image = candidate.image
    return (
        "<article_context>\n"
        f"Article: {candidate.article.title}\n"
        f"Section: {image.heading}\n"
        f"Text before the image: {image.text_before}\n"
        f"Text after the image: {image.text_after}\n"
        "</article_context>\n"
        "Describe the image."
    )
