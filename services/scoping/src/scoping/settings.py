from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SCOPING_", extra="ignore", env_ignore_empty=True)

    # Shared across services, so read without the service prefix.
    anthropic_api_key: SecretStr | None = Field(None, validation_alias="ANTHROPIC_API_KEY")
    llm_model: str = Field("claude-opus-5-5", validation_alias="LLM_MODEL")
    log_level: str = Field("info", validation_alias="LOG_LEVEL")
    demo_passcode: SecretStr | None = Field(None, validation_alias="DEMO_PASSCODE")
    llm_rate_limit_per_minute: int = Field(10, validation_alias="LLM_RATE_LIMIT_PER_MINUTE")
    daily_llm_spend_cap_usd: float = Field(5.0, validation_alias="DAILY_LLM_SPEND_CAP_USD")
    cors_origins: list[str] = Field(default_factory=list, validation_alias="CORS_ORIGINS")

    knowledge_url: str = "http://localhost:8001"
    data_dir: Path = Path("../../data/scoping")
    prompts_dir: Path = Path("../../prompts/scoping")
    pricing_path: Path = Path("../../config/pricing.json")


@lru_cache
def get_settings() -> Settings:
    return Settings()
