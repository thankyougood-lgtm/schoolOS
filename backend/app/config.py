from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "schoolOS API"
    database_url: str = "sqlite+aiosqlite:///./schoolos.db"

    workos_api_key: str = ""
    workos_client_id: str = ""
    workos_cookie_password: str = ""
    workos_redirect_uri: str = "http://localhost:8000/auth/callback"

    session_cookie_name: str = "wos_session"
    session_cookie_secure: bool = False

    # Secret used to sign short-lived resumption tokens and verification links.
    app_secret: str = "dev-change-me"

    reentry_max_failures: int = 5
    reentry_lock_minutes: int = 15
    resumption_token_ttl_seconds: int = 120
    verification_base_url: str = "http://localhost:8000"


@lru_cache
def get_settings() -> Settings:
    return Settings()
