from functools import lru_cache
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Effort = Literal["low", "medium", "high"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SCOPING_", extra="ignore", env_ignore_empty=True)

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

    knowledge_url: str = "http://localhost:8001"
    # Knowledge rate-limits queries per address, so a long requirement list has to wait its turn.
    knowledge_timeout_seconds: float = 90.0
    knowledge_rate_limit_wait_seconds: float = 15.0
    knowledge_max_attempts: int = 8

    transcripts_dir: Path = Path("transcripts")
    chunk_tokens: int = 1500
    chunk_overlap_tokens: int = 150
    quote_match_threshold: float = 0.85
    duplicate_threshold: float = 0.8
    max_requirements: int = 40
    extract_max_tokens: int = 4000
    scope_max_tokens: int = 4000
    estimate_max_tokens: int = 4000
    match_max_tokens: int = 4000
    feasibility_max_tokens: int = 400
    transcript_max_chars: int = 80_000
    risk_buffer_pct: float = 15.0
    # Placeholder rate; set SCOPING_HOURLY_RATE_INR to the agency's real rate.
    hourly_rate_inr: int = 1500
    data_dir: Path = Path("../../data/scoping")
    prompts_dir: Path = Path("../../prompts/scoping")
    pricing_path: Path = Path("../../config/pricing.json")

    @model_validator(mode="after")
    def _anthropic_needs_key(self) -> Self:
        if self.llm_provider == "anthropic" and self.anthropic_api_key is None:
            raise ValueError("LLM_PROVIDER=anthropic requires ANTHROPIC_API_KEY")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
