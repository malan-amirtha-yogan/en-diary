from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Model names and secrets live here so the app never carries either."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    gemini_api_key: str = ""
    extraction_model: str = "gemini-3.6-flash"
    embedding_model: str = "gemini-embedding-001"
    api_secret: str = ""
    rate_limit_requests: int = 30
    rate_limit_window_seconds: int = 60


@lru_cache
def get_settings() -> Settings:
    return Settings()
