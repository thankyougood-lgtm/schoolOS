from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.base import WorkOSAuthResult, WorkOSUser
from app.models import User, UserStatus

from .conftest import FakeAuthService


async def _login_and_callback(
    client: AsyncClient,
    auth_service: FakeAuthService,
    *,
    role: str | None = None,
    code: str = "good-code",
    workos_user: WorkOSUser | None = None,
):
    params = {"role": role} if role else None
    login = await client.get("/auth/login", params=params, follow_redirects=False)
    state = auth_service.last_state
    auth_service.code_results[code] = WorkOSAuthResult(
        user=workos_user or WorkOSUser(id="user_123", email="ada@example.com"),
        sealed_session="sealed-session-123",
    )
    return login, await client.get(
        "/auth/callback", params={"code": code, "state": state}, follow_redirects=False
    )


async def test_login_redirects_to_workos_with_state(
    client: AsyncClient, auth_service: FakeAuthService
) -> None:
    response = await client.get("/auth/login", follow_redirects=False)

    assert response.status_code == 302
    assert response.headers["location"].startswith(auth_service.authorization_url)
    assert auth_service.last_redirect_uri == "http://testserver/auth/callback"
    assert auth_service.last_state


async def test_login_rejects_admin_self_registration(client: AsyncClient) -> None:
    response = await client.get("/auth/login", params={"role": "super_admin"})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


async def test_callback_creates_active_student_and_sets_cookie(
    client: AsyncClient,
    auth_service: FakeAuthService,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _, callback = await _login_and_callback(client, auth_service, role="student")

    assert callback.status_code == 200
    body = callback.json()
    assert body["email"] == "ada@example.com"
    assert body["role"] == "student"
    assert body["status"] == "active"
    assert "google_sub" not in body
    assert "wos_session" in callback.cookies

    async with session_factory() as session:
        count = await session.scalar(select(func.count()).select_from(User))
    assert count == 1


async def test_callback_creates_pending_teacher(
    client: AsyncClient, auth_service: FakeAuthService
) -> None:
    _, callback = await _login_and_callback(client, auth_service, role="teacher")

    assert callback.status_code == 200
    assert callback.json()["role"] == "teacher"
    assert callback.json()["status"] == "pending"


async def test_callback_reuses_existing_user_and_keeps_role(
    client: AsyncClient,
    auth_service: FakeAuthService,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _, first = await _login_and_callback(client, auth_service, role="student")
    assert first.status_code == 200

    async with session_factory() as session:
        user = await session.scalar(select(User))
        user.role = "super_admin"
        user.status = UserStatus.ACTIVE.value
        await session.commit()

    _, second = await _login_and_callback(client, auth_service, role="student")

    assert second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert second.json()["role"] == "super_admin"
    async with session_factory() as session:
        count = await session.scalar(select(func.count()).select_from(User))
    assert count == 1


async def test_callback_rejects_disabled_user(
    client: AsyncClient,
    auth_service: FakeAuthService,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _, first = await _login_and_callback(client, auth_service, role="student")
    assert first.status_code == 200

    async with session_factory() as session:
        user = await session.scalar(select(User))
        user.status = UserStatus.DISABLED.value
        await session.commit()

    _, second = await _login_and_callback(client, auth_service, role="student")

    assert second.status_code == 403
    assert second.json()["error"]["code"] == "forbidden"
    assert "wos_session" not in second.cookies


async def test_callback_rejects_invalid_authorization_code(
    client: AsyncClient, auth_service: FakeAuthService
) -> None:
    login = await client.get("/auth/login", follow_redirects=False)
    assert login.status_code == 302
    state = auth_service.last_state

    response = await client.get("/auth/callback", params={"code": "bad-code", "state": state})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_callback_rejects_tampered_state(
    client: AsyncClient, auth_service: FakeAuthService
) -> None:
    auth_service.code_results["good-code"] = WorkOSAuthResult(
        user=WorkOSUser(id="user_123", email="ada@example.com"),
        sealed_session="sealed-session-123",
    )

    response = await client.get(
        "/auth/callback", params={"code": "good-code", "state": "not-a-valid-state"}
    )

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "validation_error"


async def test_me_requires_authentication(client: AsyncClient) -> None:
    response = await client.get("/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_me_returns_current_active_user(
    client: AsyncClient,
    auth_service: FakeAuthService,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _, callback = await _login_and_callback(client, auth_service, role="student")
    auth_service.sessions["sealed-session-123"] = WorkOSUser(id="user_123", email="ada@example.com")

    response = await client.get("/auth/me")

    assert response.status_code == 200
    assert response.json()["id"] == callback.json()["id"]


async def test_me_blocks_pending_teacher(
    client: AsyncClient,
    auth_service: FakeAuthService,
) -> None:
    await _login_and_callback(client, auth_service, role="teacher")
    auth_service.sessions["sealed-session-123"] = WorkOSUser(id="user_123", email="ada@example.com")

    response = await client.get("/auth/me")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


async def test_logout_clears_session_cookie(client: AsyncClient) -> None:
    response = await client.post("/auth/logout")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    set_cookie = response.headers.get("set-cookie", "")
    assert "wos_session=" in set_cookie
