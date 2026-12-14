from functools import lru_cache
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Effort = Literal["low", "medium", "high"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="KNOWLEDGE_", extra="ignore", env_ignore_empty=True
    )

    # Shared across services, so read without the service prefix.
    llm_provider: Literal["anthropic", "stub"] = Field("stub", validation_alias="LLM_PROVIDER")
    anthropic_api_key: SecretStr | None = Field(None, validation_alias="ANTHROPIC_API_KEY")
    llm_model_main: str = Field("claude-sonnet-5-5", validation_alias="LLM_MODEL_MAIN")
    llm_model_fast: str = Field("claude-haiku-5-5", validation_alias="LLM_MODEL_FAST")
    llm_effort_main: Effort = Field("medium", validation_alias="LLM_EFFORT_MAIN")
    llm_effort_fast: Effort = Field("low", validation_alias="LLM_EFFORT_FAST")
    llm_ledger_path: Path = Field(
        Path("../../data/llm_ledger.sqlite"), validation_alias="LLM_LEDGER_PATH"
    )
    daily_llm_spend_cap_usd: float = Field(2.0, validation_alias="DAILY_LLM_SPEND_CAP_USD")
    llm_rate_limit_per_minute: int = Field(10, validation_alias="LLM_RATE_LIMIT_PER_MINUTE")
    log_level: str = Field("info", validation_alias="LOG_LEVEL")
    demo_passcode: SecretStr | None = Field(None, validation_alias="DEMO_PASSCODE")
    cors_origins: list[str] = Field(default_factory=list, validation_alias="CORS_ORIGINS")

    llm_max_attempts: int = 3
    llm_backoff_base_seconds: float = 1.0
    llm_backoff_max_seconds: float = 20.0
    llm_timeout_seconds: float = 60.0

    sitemap_url: str = "https://support.brilliantdirectories.com/support/sitemap.xml"
    article_path_pattern: str = r"^/support/solutions/articles/(\d+)(?:-[^/]*)?$"
    crawl_user_agent: str = (
        "ai-tech-consultant-ingest/0.1 (internal help-center index; honours robots.txt)"
    )
    crawl_concurrency: int = 3
    crawl_delay_seconds: float = 1.0
    crawl_timeout_seconds: float = 20.0
    crawl_max_attempts: int = 3
    crawl_backoff_base_seconds: float = 1.0
    crawl_backoff_max_seconds: float = 30.0
    image_context_chars: int = 200
    ingest_db_path: Path = Path("../../data/knowledge/ingest.sqlite")

    index_db_path: Path = Path("../../data/knowledge/index.sqlite")
    chunk_strategy: Literal["sections", "fixed"] = "sections"
    chunk_min_tokens: int = 350
    chunk_max_tokens: int = 500
    chunk_overlap_tokens: int = 60
    # A short paragraph right before a numbered list or table is its lead-in; keep them together.
    chunk_lead_in_max_tokens: int = 80
    fixed_chunk_tokens: int = 500
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_cache_dir: Path = Path("../../data/models")
    embedding_batch_size: int = 32
    # bge models expect this instruction on queries, not on passages.
    embedding_query_prefix: str = "Represent this sentence for searching relevant passages: "
    retrieval_candidates: int = 20
    rrf_k: int = 60
    # Vector search was clearly better on customer phrasing; keyword still lifts exact UI terms.
    rrf_weight_vector: float = 2.0
    rrf_weight_keyword: float = 1.0
    search_default_mode: Literal["vector", "keyword", "hybrid"] = "hybrid"
    search_default_k: int = 5

    max_image_descriptions: int = 100
    image_max_bytes: int = 5_000_000
    image_description_max_tokens: int = 1024
    data_dir: Path = Path("../../data/knowledge")
    snapshot_dir: Path = Path("../../deploy/data/knowledge")
    escalations_db_path: Path = Path("../../data/knowledge/escalations.sqlite")

    # Cosine similarity of the best evidence; below this the question is escalated unanswered.
    relevance_threshold: float = 0.70
    query_default_top_k: int = 5
    query_max_top_k: int = 10
    question_max_chars: int = 2000
    answer_max_tokens: int = 1200
    snippet_chars: int = 240
    extractive_passages: int = 3
    extractive_passage_chars: int = 400
    # Proxies in front of the app that append to X-Forwarded-For (Caddy, the HF proxy). 0 = none.
    trusted_proxy_hops: int = 0

    refresh_enabled: bool = False
    refresh_hour_utc: int = 3
    prompts_dir: Path = Path("../../prompts/knowledge")
    pricing_path: Path = Path("../../config/pricing.json")

    @model_validator(mode="after")
    def _anthropic_needs_key(self) -> Self:
        if self.llm_provider == "anthropic" and self.anthropic_api_key is None:
            raise ValueError("LLM_PROVIDER=anthropic requires ANTHROPIC_API_KEY")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
