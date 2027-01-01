import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated
from urllib.parse import urlparse

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# One shared .env at the project root configures both backend and frontend.
ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"

DEV_SECRET = "dev-change-me"
PLACEHOLDER_SECRET = "replace-with-a-long-random-secret"
UNSAFE_SECRETS = {DEV_SECRET, PLACEHOLDER_SECRET}
LOCAL_HOSTS = ("localhost", "127.0.0.1", "0.0.0.0")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT_ENV_FILE, env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "schoolOS API"
    # development | production. Production rejects dev secrets and localhost URLs.
    environment: str = "development"
    database_url: str = "sqlite+aiosqlite:///./schoolos.db"
    # Direct (non-pooled) connection for migrations. Neon calls this
    # DATABASE_URL_UNPOOLED. App runtime queries use database_url instead.
    database_url_unpooled: str | None = None

    # JWT signing. Use a long random value in production.
    jwt_secret: str = DEV_SECRET
    jwt_issuer: str = "schoolos"
    access_token_ttl_seconds: int = 900
    refresh_token_ttl_seconds: int = 604800
    password_min_length: int = 8
    # Failed password logins allowed per client and email inside the window.
    login_max_failures: int = 10
    login_lock_minutes: int = 15

    # Browser origins allowed to call the API. The client sends JWTs in the
    # Authorization header, so credentials (cookies) stay disabled.
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3001"]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        text = value.strip()
        if not text:
            return []
        if text.startswith("["):
            parsed = json.loads(text)
            if not isinstance(parsed, list):
                raise ValueError("CORS_ORIGINS must be a list")
            return parsed
        return [item.strip().rstrip("/") for item in text.split(",") if item.strip()]

    # Secret used to sign short-lived resumption tokens and verification links.
    app_secret: str = DEV_SECRET

    reentry_max_failures: int = 5
    reentry_lock_minutes: int = 15
    resumption_token_ttl_seconds: int = 120
    verification_base_url: str = "http://localhost:8000"

    @property
    def migration_database_url(self) -> str:
        return self.database_url_unpooled or self.database_url

    @model_validator(mode="after")
    def check_production_settings(self) -> "Settings":
        if self.environment.lower() != "production":
            return self

        problems: list[str] = []
        pooled = urlparse(self.database_url)
        if pooled.scheme not in {"postgresql", "postgres", "postgresql+psycopg"}:
            problems.append("DATABASE_URL must be a PostgreSQL URL in production")
        elif "-pooler" not in (pooled.hostname or ""):
            problems.append(
                "DATABASE_URL must use the Neon pooled connection string (hostname with -pooler)"
            )
        direct = urlparse(self.database_url_unpooled or "")
        if direct.scheme not in {"postgresql", "postgres", "postgresql+psycopg"}:
            problems.append("DATABASE_URL_UNPOOLED must be a direct PostgreSQL URL")
        elif "-pooler" in (direct.hostname or ""):
            problems.append(
                "DATABASE_URL_UNPOOLED must use the direct Neon connection string (no -pooler)"
            )
        for name, value in (("JWT_SECRET", self.jwt_secret), ("APP_SECRET", self.app_secret)):
            if value in UNSAFE_SECRETS or len(value) < 32:
                problems.append(f"{name} must be a random value of at least 32 characters")
        for origin in self.cors_origins:
            parsed = urlparse(origin)
            if parsed.scheme not in {"http", "https"} or parsed.hostname is None:
                problems.append(f"CORS_ORIGINS has an invalid origin: {origin}")
            elif parsed.hostname in LOCAL_HOSTS:
                problems.append(
                    "CORS_ORIGINS must not contain localhost or 127.0.0.1 in production"
                )
        verification = urlparse(self.verification_base_url)
        if (
            verification.scheme != "https"
            or verification.hostname is None
            or verification.hostname in LOCAL_HOSTS
        ):
            problems.append(
                "VERIFICATION_BASE_URL must be an https URL and must not point to "
                "localhost in production"
            )
        if problems:
            raise ValueError("Invalid production configuration: " + "; ".join(problems))
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
