from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    justpaid_api_key: str = Field(default="")
    justpaid_base_url: str = Field(default="")
    request_timeout_seconds: float = Field(default=30.0)
    portfolio_detail_fetch_concurrency: int = Field(default=5)
    openai_api_key: str = Field(default="")
    openai_model: str = Field(default="gpt-4o-mini")
    openai_timeout_seconds: float = Field(default=20.0)
    demo_mode: bool = Field(default=True)
    demo_curated_contract_uuids: tuple[str, ...] = Field(
        default=(
            "343514d6-b9fc-4151-b67b-ef4e7e8a89e9",
            "e1477675-3d90-406b-a640-6527ca53936c",
            "a425c23c-d579-4ebe-bcee-e1659f47759a",
            "6624926b-e6a2-43a8-b7c6-ace0be839ab4",
            "9fe88cd6-151b-4e98-8478-4455cc89e73c",
        )
    )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
