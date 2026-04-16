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
    openclaw_base_url: str = Field(default="http://127.0.0.1:18789")
    openclaw_gateway_token: str = Field(default="")
    openclaw_timeout_seconds: float = Field(default=10.0)
    openclaw_reasoning_enabled: bool = Field(default=True)
    openclaw_reasoning_timeout_seconds: float = Field(default=2.0)
    slack_bot_token: str = Field(default="")
    slack_default_channel: str = Field(default="")
    slack_default_dm: str = Field(default="")
    slack_timeout_seconds: float = Field(default=10.0)
    demo_mode: bool = Field(default=True)
    demo_curated_contract_uuids: tuple[str, ...] = Field(
        default=(
            "9fe88cd6-151b-4e98-8478-4455cc89e73c",
            "6624926b-e6a2-43a8-b7c6-ace0be839ab4",
            "a425c23c-d579-4ebe-bcee-e1659f47759a",
            "26966960-ff22-4e18-8ead-dc83725fdb6a",
            "e1530c6e-9750-4303-bcec-aad5500b67c7",
            "808f8ea2-9d0e-4807-b254-263d0e085287",
            "3b191a81-b459-44a1-835f-323f28946fce",
            "fec0b782-0929-4735-aef7-1080b7662824",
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
