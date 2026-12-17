from collections.abc import AsyncIterator

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.auth.base import WorkOSAuthResult, WorkOSUser
from app.config import Settings
from app.db import Base
from app.main import create_app


class FakeAuthService:
    """Test double for the WorkOS adapter. Mirrors the real service interface."""

    def __init__(self) -> None:
        self.authorization_url = "https://auth.example.test/authorize"
        self.code_results: dict[str, WorkOSAuthResult] = {}
        self.sessions: dict[str, WorkOSUser] = {}
        self.last_redirect_uri: str | None = None
        self.last_state: str | None = None

    def get_authorization_url(self, redirect_uri: str, state: str) -> str:
        self.last_redirect_uri = redirect_uri
        self.last_state = state
        return f"{self.authorization_url}?redirect_uri={redirect_uri}&state={state}"

    def authenticate_with_code(self, code: str) -> WorkOSAuthResult:
        if code not in self.code_results:
            raise RuntimeError("invalid authorization code")
        return self.code_results[code]

    def authenticate_session(self, sealed_session: str) -> WorkOSUser | None:
        return self.sessions.get(sealed_session)


def make_settings() -> Settings:
    return Settings(
        _env_file=None,
        workos_api_key="sk_test_key",
        workos_client_id="client_test",
        workos_cookie_password="a" * 32,
        workos_redirect_uri="http://testserver/auth/callback",
        database_url="sqlite+aiosqlite:///:memory:",
    )


@pytest_asyncio.fixture
async def engine(tmp_path) -> AsyncIterator[AsyncEngine]:
    db_engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")
    async with db_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield db_engine
    await db_engine.dispose()


@pytest_asyncio.fixture
async def session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)


@pytest_asyncio.fixture
def auth_service() -> FakeAuthService:
    return FakeAuthService()


@pytest_asyncio.fixture
async def app(session_factory, auth_service):
    return create_app(
        settings=make_settings(),
        session_factory=session_factory,
        auth_service=auth_service,
    )


@pytest_asyncio.fixture
async def client(app) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        yield async_client
