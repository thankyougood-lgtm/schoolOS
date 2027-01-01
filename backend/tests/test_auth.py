from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import User, UserStatus

PASSWORD = "correct-horse-battery"


async def _register(
    client: AsyncClient,
    email: str = "ada@example.com",
    password: str = PASSWORD,
    role: str = "student",
):
    payload: dict[str, str] = {"email": email, "password": password, "role": role}
    if role == "student":
        payload["grade"] = "Grade 10"
        payload["section"] = "A"
    return await client.post("/auth/register", json=payload)


async def _login(client: AsyncClient, email: str = "ada@example.com", password: str = PASSWORD):
    return await client.post("/auth/login", json={"email": email, "password": password})


async def test_register_generic_signup_student_with_grade_and_section(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    # Mirrors the payload the frontend sign-up page sends for a student role.
    response = await client.post(
        "/auth/register",
        json={
            "email": "genericstudent@example.com",
            "password": PASSWORD,
            "role": "student",
            "full_name": "Generic Student",
            "phone": "+251911000000",
            "grade": "Grade 9",
            "section": "A",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "genericstudent@example.com"
    assert body["role"] == "student"
    assert body["status"] == "active"
    assert body["grade"] == "Grade 9"
    assert body["section"] == "A"


async def test_register_creates_active_student(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    response = await _register(client)

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "ada@example.com"
    assert body["role"] == "student"
    assert body["status"] == "active"
    assert "password" not in response.text
    assert "password_hash" not in response.text

    async with session_factory() as session:
        count = await session.scalar(select(func.count()).select_from(User))
        stored = await session.scalar(select(User))
    assert count == 1
    assert stored is not None
    assert stored.password_hash.startswith("scrypt$")


async def test_register_saves_student_profile_fields(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    response = await client.post(
        "/auth/register",
        json={
            "email": "ada@example.com",
            "password": PASSWORD,
            "role": "student",
            "full_name": "Ada Lovelace",
            "phone": "+251911000000",
            "date_of_birth": "2008-05-12",
            "grade": "Grade 10",
            "section": "B",
            "guardian_name": "Mary Lovelace",
            "guardian_phone": "+251911000001",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["date_of_birth"] == "2008-05-12"
    assert body["grade"] == "Grade 10"
    assert body["section"] == "B"
    assert body["guardian_name"] == "Mary Lovelace"
    assert body["guardian_phone"] == "+251911000001"

    async with session_factory() as session:
        stored = await session.scalar(select(User))
    assert stored is not None
    assert stored.date_of_birth.isoformat() == "2008-05-12"
    assert stored.grade == "Grade 10"
    assert stored.section == "B"
    assert stored.guardian_name == "Mary Lovelace"
    assert stored.guardian_phone == "+251911000001"


async def test_register_requires_valid_student_grade_and_section(client: AsyncClient) -> None:
    missing = await client.post(
        "/auth/register",
        json={"email": "ada@example.com", "password": PASSWORD, "role": "student"},
    )
    assert missing.status_code == 400
    assert missing.json()["error"]["code"] == "validation_error"

    bad_grade = await client.post(
        "/auth/register",
        json={
            "email": "ada@example.com",
            "password": PASSWORD,
            "role": "student",
            "grade": "Grade 8",
            "section": "A",
        },
    )
    assert bad_grade.status_code == 400

    bad_section = await client.post(
        "/auth/register",
        json={
            "email": "ada@example.com",
            "password": PASSWORD,
            "role": "student",
            "grade": "Grade 10",
            "section": "Z",
        },
    )
    assert bad_section.status_code == 400


async def test_register_saves_teacher_father_name(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    response = await client.post(
        "/auth/register",
        json={
            "email": "t@example.com",
            "password": PASSWORD,
            "role": "teacher",
            "father_name": "John Teacher",
        },
    )

    assert response.status_code == 201
    assert response.json()["father_name"] == "John Teacher"
    async with session_factory() as session:
        stored = await session.scalar(select(User))
    assert stored is not None
    assert stored.father_name == "John Teacher"


async def test_register_ignores_fields_for_other_roles(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    teacher = await client.post(
        "/auth/register",
        json={
            "email": "t@example.com",
            "password": PASSWORD,
            "role": "teacher",
            "father_name": "John Teacher",
            "grade": "Grade 10",
            "section": "A",
            "guardian_name": "Mary Guardian",
        },
    )
    assert teacher.status_code == 201
    assert teacher.json()["grade"] == ""
    assert teacher.json()["section"] == ""
    assert teacher.json()["guardian_name"] == ""

    student = await client.post(
        "/auth/register",
        json={
            "email": "s@example.com",
            "password": PASSWORD,
            "role": "student",
            "grade": "Grade 9",
            "section": "A",
            "father_name": "John Teacher",
        },
    )
    assert student.status_code == 201
    assert student.json()["father_name"] == ""

    async with session_factory() as session:
        users = {u.email: u for u in await session.scalars(select(User))}
    assert users["t@example.com"].grade == ""
    assert users["t@example.com"].guardian_name == ""
    assert users["t@example.com"].father_name == "John Teacher"
    assert users["s@example.com"].grade == "Grade 9"
    assert users["s@example.com"].father_name == ""


async def test_register_rejects_future_date_of_birth(client: AsyncClient) -> None:
    response = await client.post(
        "/auth/register",
        json={
            "email": "ada@example.com",
            "password": PASSWORD,
            "role": "student",
            "grade": "Grade 10",
            "section": "A",
            "date_of_birth": "2999-01-01",
        },
    )

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "validation_error"


async def test_register_creates_pending_teacher(client: AsyncClient) -> None:
    response = await _register(client, role="teacher")

    assert response.status_code == 201
    assert response.json()["role"] == "teacher"
    assert response.json()["status"] == "pending"


async def test_first_system_admin_activates_immediately(client: AsyncClient) -> None:
    response = await _register(client, email="sys@example.com", role="system_admin")

    assert response.status_code == 201
    assert response.json()["role"] == "system_admin"
    assert response.json()["status"] == "active"
    assert (await _login(client, email="sys@example.com")).status_code == 200


async def test_later_system_admin_waits_for_verification(client: AsyncClient) -> None:
    assert (
        await _register(client, email="sys@example.com", role="system_admin")
    ).status_code == 201
    second = await _register(client, email="sys2@example.com", role="system_admin")

    assert second.status_code == 201
    assert second.json()["status"] == "pending"
    blocked = await _login(client, email="sys2@example.com")
    assert blocked.status_code == 403


async def test_super_admin_needs_existing_system_admin(client: AsyncClient) -> None:
    response = await _register(client, email="sup@example.com", role="super_admin")

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "wrong_state"

    await _register(client, email="sys@example.com", role="system_admin")
    allowed = await _register(client, email="sup@example.com", role="super_admin")

    assert allowed.status_code == 201
    assert allowed.json()["status"] == "pending"
    assert (await _login(client, email="sup@example.com")).status_code == 403


async def test_register_rejects_duplicate_email(client: AsyncClient) -> None:
    assert (await _register(client)).status_code == 201
    duplicate = await _register(client)

    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "email_taken"


async def test_register_rejects_short_password(client: AsyncClient) -> None:
    response = await _register(client, password="short")

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "validation_error"


async def test_login_returns_bearer_tokens_without_cookie(client: AsyncClient) -> None:
    await _register(client)
    response = await _login(client)

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["refresh_token"]
    assert body["expires_in"] > 0
    assert body["user"]["email"] == "ada@example.com"
    assert "set-cookie" not in response.headers


async def test_login_rejects_wrong_password(client: AsyncClient) -> None:
    await _register(client)
    response = await _login(client, password="wrong-password")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_login_is_rate_limited_after_repeated_failures(client: AsyncClient) -> None:
    await _register(client)
    for _ in range(10):
        assert (await _login(client, password="wrong-password")).status_code == 401

    blocked = await _login(client)
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "too_many_attempts"


async def test_login_blocks_pending_teacher(client: AsyncClient) -> None:
    await _register(client, role="teacher")
    response = await _login(client)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


async def test_login_blocks_disabled_user(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await _register(client)
    async with session_factory() as session:
        user = await session.scalar(select(User))
        assert user is not None
        user.status = UserStatus.DISABLED.value
        await session.commit()

    response = await _login(client)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


async def test_me_requires_bearer_token(client: AsyncClient) -> None:
    response = await client.get("/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_me_rejects_cookie_session(client: AsyncClient) -> None:
    await _register(client)
    login = await _login(client)
    token = login.json()["access_token"]

    client.cookies.set("session", token)
    response = await client.get("/auth/me")
    client.cookies.clear()

    assert response.status_code == 401


async def test_me_returns_current_user(client: AsyncClient) -> None:
    await _register(client)
    login = await _login(client)
    token = login.json()["access_token"]

    response = await client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    assert response.json()["email"] == "ada@example.com"


async def test_me_rejects_invalid_token(client: AsyncClient) -> None:
    response = await client.get("/auth/me", headers={"Authorization": "Bearer not-a-token"})

    assert response.status_code == 401


async def test_refresh_issues_new_access_token(client: AsyncClient) -> None:
    await _register(client)
    login = await _login(client)
    refresh_token = login.json()["refresh_token"]

    response = await client.post("/auth/refresh", json={"refresh_token": refresh_token})

    assert response.status_code == 200
    assert response.json()["access_token"]


async def test_refresh_rejects_access_token(client: AsyncClient) -> None:
    await _register(client)
    login = await _login(client)
    access_token = login.json()["access_token"]

    response = await client.post("/auth/refresh", json={"refresh_token": access_token})

    assert response.status_code == 401


async def test_logout_invalidates_existing_tokens(client: AsyncClient) -> None:
    await _register(client)
    login = await _login(client)
    access_token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    logout = await client.post("/auth/logout", headers=headers)
    assert logout.status_code == 200
    assert logout.json() == {"status": "ok"}

    response = await client.get("/auth/me", headers=headers)
    assert response.status_code == 401

    refresh = await client.post(
        "/auth/refresh", json={"refresh_token": login.json()["refresh_token"]}
    )
    assert refresh.status_code == 401
