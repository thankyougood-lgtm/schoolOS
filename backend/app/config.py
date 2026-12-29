from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "schoolOS API"
    database_url: str = "sqlite+aiosqlite:///./schoolos.db"

    # JWT signing. Use a long random value in production.
    jwt_secret: str = "dev-change-me"
    jwt_issuer: str = "schoolos"
    access_token_ttl_seconds: int = 900
    refresh_token_ttl_seconds: int = 604800
    password_min_length: int = 8

    # Browser origins allowed to call the API. The client sends JWTs in the
    # Authorization header, so credentials (cookies) stay disabled.
    cors_origins: list[str] = ["http://localhost:3001"]

    # Secret used to sign short-lived resumption tokens and verification links.
    app_secret: str = "dev-change-me"

    reentry_max_failures: int = 5
    reentry_lock_minutes: int = 15
    resumption_token_ttl_seconds: int = 120
    verification_base_url: str = "http://localhost:8000"


@lru_cache
def get_settings() -> Settings:
    return Settings()
