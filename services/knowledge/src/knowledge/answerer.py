import re
import time
import uuid
from dataclasses import dataclass

import numpy as np
from pydantic import BaseModel, ConfigDict

from knowledge.api.schemas import QueryResult, Screenshot, Source
from knowledge.citations import map_citations
from knowledge.escalations import EscalationStore
from knowledge.index.embedder import Vectors
from knowledge.index.retriever import Retriever, SearchMode
from knowledge.llm.client import LLMClient, Tier
from knowledge.llm.prompts import Prompt
from knowledge.settings import Settings

ESCALATED_ANSWER = (
    "The help center does not cover this clearly enough to answer it safely, "
    "so the question has been passed to an expert."
)
MAX_EXPERT_BLOCKS = 2
EXTRACTIVE_PREFIX = "No LLM configured: showing the most relevant help-center passages."
EXTRACTIVE_MODEL = "none"
EXTRACTIVE_VERSION = "extractive.v1"
# Stops evidence text from closing the tags it is wrapped in.
TAG_BREAKOUT = re.compile(r"</?\s*(evidence|block|question)\b[^>]*>", re.IGNORECASE)
# Snippets are shown as plain text, so markdown syntax and image placeholders come out.
MARKDOWN_NOISE = re.compile(r"\[image \d+\]|^#{1,6}\s+|\*+|`+", re.MULTILINE)
MARKDOWN_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")


class AnswerOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: str
    cited_ids: list[int]
    insufficient: bool


@dataclass(frozen=True)
class EvidenceBlock:
    source: Source
    text: str
    image: Screenshot | None


class Answerer:
    def __init__(
        self,
        settings: Settings,
        retriever: Retriever,
        escalations: EscalationStore,
        llm: LLMClient,
        prompt: Prompt,
    ) -> None:
        self._settings = settings
        self._retriever = retriever
        self._escalations = escalations
        self._llm = llm
        self._prompt = prompt

    async def ask(self, question: str, top_k: int) -> QueryResult:
        started = time.monotonic()
        query_vector = self._retriever.embed_query(question)
        blocks = self._expert_blocks(query_vector) + self._help_center_blocks(
            question, top_k, query_vector
        )
        best = max((b.source.score for b in blocks), default=0.0)
        if best < self._settings.relevance_threshold:
            reason = (
                f"Best evidence similarity {best:.2f} is below the "
                f"{self._settings.relevance_threshold:.2f} relevance threshold."
            )
            return self._escalate(question, reason, blocks, started, model="none")

        # Without a model nothing is written for the reader; they get the passages themselves.
        if self._llm.provider_name == "stub":
            return self._extract(blocks, started)

        completion = await self._llm.structured(
            prompt=self._prompt,
            tier=Tier.MAIN,
            content=_user_message(question, blocks),
            schema=AnswerOutput,
            max_tokens=self._settings.answer_max_tokens,
        )
        output = completion.output
        cited = map_citations(output.answer, output.cited_ids, len(blocks))
        model = completion.record.model
        if output.insufficient:
            reason = "The model judged the evidence insufficient to answer."
            return self._escalate(question, reason, blocks, started, model)
        if not cited.blocks:
            reason = "The model's answer cited no evidence."
            return self._escalate(question, reason, blocks, started, model)

        return QueryResult(
            request_id=_request_id(),
            status="answered",
            answer=cited.answer,
            sources=[blocks[n - 1].source for n in cited.blocks],
            images=[b.image for b in blocks if b.image is not None],
            escalation_id=None,
            model=model,
            prompt_version=self._prompt.ref,
            latency_ms=_elapsed_ms(started),
        )

    def _extract(self, blocks: list[EvidenceBlock], started: float) -> QueryResult:
        relevant = [b for b in blocks if b.source.score >= self._settings.relevance_threshold]
        shown = relevant[: self._settings.extractive_passages]
        passages = [
            f"{n}. {b.source.title}: "
            f"{_snippet(b.text, self._settings.extractive_passage_chars)} [{n}]"
            for n, b in enumerate(shown, start=1)
        ]
        return QueryResult(
            request_id=_request_id(),
            status="answered",
            answer="\n\n".join([EXTRACTIVE_PREFIX, *passages]),
            sources=[b.source for b in shown],
            images=[b.image for b in shown if b.image is not None],
            escalation_id=None,
            model=EXTRACTIVE_MODEL,
            prompt_version=EXTRACTIVE_VERSION,
            latency_ms=_elapsed_ms(started),
        )

    def _help_center_blocks(
        self, question: str, top_k: int, query_vector: Vectors
    ) -> list[EvidenceBlock]:
        hits = self._retriever.search(
            question, SearchMode(self._settings.search_default_mode), top_k, query_vector
        )
        blocks = []
        for hit in hits:
            chunk = hit.chunk
            source = Source(
                id=chunk.chunk_id,
                title=chunk.title,
                url=chunk.url,
                section=" > ".join(chunk.section_path) or "Introduction",
                snippet=_snippet(chunk.text, self._settings.snippet_chars),
                score=round(hit.similarity, 4),
            )
            image = None
            if chunk.kind == "image" and chunk.image_refs:
                image = Screenshot(url=chunk.image_refs[0], summary=_image_summary(chunk.text))
            blocks.append(EvidenceBlock(source=source, text=chunk.text, image=image))
        return blocks

    def _expert_blocks(self, query_vector: Vectors) -> list[EvidenceBlock]:
        answers, matrix = self._escalations.searchable_answers()
        if not answers:
            return []
        similarities = matrix @ query_vector
        best = np.argsort(-similarities)[:MAX_EXPERT_BLOCKS]
        return [
            EvidenceBlock(
                source=Source(
                    id=f"expert:{answers[i].escalation_id}",
                    title=f"Expert answer: {answers[i].question}",
                    url="",
                    section=f"Answered by {answers[i].expert}",
                    snippet=_snippet(answers[i].answer, self._settings.snippet_chars),
                    score=round(float(similarities[i]), 4),
                ),
                text=answers[i].answer,
                image=None,
            )
            for i in best
            if similarities[i] >= self._settings.relevance_threshold
        ]

    def _escalate(
        self,
        question: str,
        reason: str,
        blocks: list[EvidenceBlock],
        started: float,
        model: str,
    ) -> QueryResult:
        evidence: list[dict[str, object]] = [
            {
                "id": b.source.id,
                "title": b.source.title,
                "url": b.source.url,
                "score": b.source.score,
            }
            for b in blocks
        ]
        escalation_id = self._escalations.open(question, reason, evidence)
        return QueryResult(
            request_id=_request_id(),
            status="insufficient_evidence",
            answer=ESCALATED_ANSWER,
            sources=[],
            images=[],
            escalation_id=escalation_id,
            model=model,
            prompt_version=self._prompt.ref,
            latency_ms=_elapsed_ms(started),
        )


def _user_message(question: str, blocks: list[EvidenceBlock]) -> str:
    parts = ["<evidence>"]
    for number, block in enumerate(blocks, start=1):
        parts.append(
            f'<block id="{number}" title="{_attr(block.source.title)}"'
            f' section="{_attr(block.source.section)}">\n{_clean(block.text)}\n</block>'
        )
    parts.append("</evidence>")
    parts.append(f"<question>\n{_clean(question)}\n</question>")
    return "\n".join(parts)


def _clean(text: str) -> str:
    return TAG_BREAKOUT.sub("", text)


def _attr(text: str) -> str:
    return _clean(text).replace('"', "'")


def _snippet(text: str, limit: int) -> str:
    plain = MARKDOWN_NOISE.sub("", MARKDOWN_LINK.sub(r"\1", text))
    collapsed = " ".join(plain.split())
    if len(collapsed) <= limit:
        return collapsed
    return collapsed[:limit].rsplit(" ", 1)[0] + "…"


def _image_summary(text: str) -> str:
    first = text.split("\n", 1)[0]
    return first.removeprefix("Screenshot: ")


def _request_id() -> str:
    return f"req_{uuid.uuid4().hex[:12]}"


def _elapsed_ms(started: float) -> int:
    return round((time.monotonic() - started) * 1000)
