import pytest
from pydantic import ValidationError

from app.config import Settings

STRONG_SECRET = "x" * 48
OTHER_STRONG_SECRET = "y" * 48


def production_settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "_env_file": None,
        "environment": "production",
        "database_url": "postgresql://user:pass@ep-test-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
        "database_url_unpooled": "postgresql://user:pass@ep-test.us-east-2.aws.neon.tech/neondb?sslmode=require",
        "jwt_secret": STRONG_SECRET,
        "app_secret": OTHER_STRONG_SECRET,
        "cors_origins": ["https://school.example.com"],
        "verification_base_url": "https://api.school.example.com",
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def test_cors_origins_accept_commas_and_json() -> None:
    comma = Settings(_env_file=None, cors_origins="https://a.example, https://b.example/")
    assert comma.cors_origins == ["https://a.example", "https://b.example"]
    json_list = Settings(_env_file=None, cors_origins='["https://a.example"]')
    assert json_list.cors_origins == ["https://a.example"]


def test_production_accepts_safe_settings() -> None:
    settings = production_settings()
    assert settings.environment == "production"
    assert settings.cors_origins == ["https://school.example.com"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"jwt_secret": "dev-change-me"},
        {"jwt_secret": "replace-with-a-long-random-secret"},
        {"app_secret": "short"},
        {"app_secret": "replace-with-a-long-random-secret"},
        {"cors_origins": ["http://localhost:3001"]},
        {"cors_origins": ["not-a-url"]},
        {"verification_base_url": "http://api.school.example.com"},
        {"verification_base_url": "https://localhost:8000"},
        {"database_url": "sqlite+aiosqlite:///./schoolos.db"},
        {"database_url_unpooled": None},
        {"database_url": "postgresql://user:pass@ep-test.us-east-2.aws.neon.tech/neondb"},
        {"database_url_unpooled": "postgresql://user:pass@ep-test-pooler.us-east-2.aws.neon.tech/neondb"},
    ],
)
def test_production_rejects_unsafe_settings(overrides: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        production_settings(**overrides)
