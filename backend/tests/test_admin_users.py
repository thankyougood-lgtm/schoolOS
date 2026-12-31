from sqlalchemy import select

from app.models import AuditEvent, Role, User
from app.security.passwords import verify_password

from .support import create_user, login

OLD_PASSWORD = "old-password-123"


async def _register_student(client, email: str = "student@example.com") -> dict:
    response = await client.post(
        "/auth/register",
        json={
            "email": email,
            "password": OLD_PASSWORD,
            "role": "student",
            "grade": "Grade 10",
            "section": "A",
        },
    )
    assert response.status_code == 201
    return response.json()


async def test_reset_password_returns_a_random_password(client, session_factory) -> None:
    admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    target = await _register_student(client)

    login(client, admin)
    first = await client.post(f"/admin/users/{target['id']}/reset-password")
    second = await client.post(f"/admin/users/{target['id']}/reset-password")

    assert first.status_code == 200
    assert second.status_code == 200
    first_password = first.json()["password"]
    second_password = second.json()["password"]
    assert first_password != OLD_PASSWORD
    assert len(first_password) >= 12
    assert first_password != second_password


async def test_reset_password_replaces_the_old_password(client, session_factory) -> None:
    admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    target = await _register_student(client)

    login(client, admin)
    fresh = (await client.post(f"/admin/users/{target['id']}/reset-password")).json()[
        "password"
    ]

    stale = await client.post(
        "/auth/login",
        json={"email": target["email"], "password": OLD_PASSWORD},
    )
    assert stale.status_code == 401

    login_as_target = await client.post(
        "/auth/login",
        json={"email": target["email"], "password": fresh},
    )
    assert login_as_target.status_code == 200

    async with session_factory() as session:
        stored = await session.scalar(select(AuditEvent).where(
            AuditEvent.action == "user.password_reset"
        ))
    assert stored is not None


async def test_reset_password_ends_open_sessions(client, session_factory) -> None:
    admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    target = await _register_student(client)
    opened = await client.post(
        "/auth/login",
        json={"email": target["email"], "password": OLD_PASSWORD},
    )
    headers = {"Authorization": f"Bearer {opened.json()['access_token']}"}

    login(client, admin)
    await client.post(f"/admin/users/{target['id']}/reset-password")

    assert (await client.get("/auth/me", headers=headers)).status_code == 401


async def test_reset_password_is_system_admin_only(client, session_factory) -> None:
    target = await _register_student(client)
    for role in (Role.STUDENT, Role.TEACHER, Role.SUPER_ADMIN):
        actor = await create_user(session_factory, role)
        login(client, actor)
        response = await client.post(f"/admin/users/{target['id']}/reset-password")
        assert response.status_code == 403


async def test_reset_password_rejects_unknown_user(client, session_factory) -> None:
    admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    login(client, admin)

    assert (await client.post("/admin/users/missing/reset-password")).status_code == 404


async def test_admin_can_create_an_active_user_with_a_random_password(
    client, session_factory
) -> None:
    admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    login(client, admin)

    created = await client.post(
        "/admin/users",
        json={
            "email": "New.Teacher@example.com",
            "full_name": "New Teacher",
            "phone": "+251 911 000 000",
            "role": "teacher",
        },
    )
    assert created.status_code == 201
    body = created.json()
    assert body["user"]["email"] == "new.teacher@example.com"
    assert body["user"]["status"] == "active"
    assert len(body["password"]) >= 12

    signed_in = await client.post(
        "/auth/login",
        json={"email": "new.teacher@example.com", "password": body["password"]},
    )
    assert signed_in.status_code == 200

    async with session_factory() as session:
        created_event = await session.scalar(
            select(AuditEvent).where(AuditEvent.action == "user.created")
        )
    assert created_event is not None

    duplicate = await client.post(
        "/admin/users",
        json={"email": "new.teacher@example.com", "role": "teacher"},
    )
    assert duplicate.status_code == 409


async def test_reset_password_stores_a_verifiable_hash(client, session_factory) -> None:
    admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    target = await _register_student(client)

    login(client, admin)
    password = (await client.post(f"/admin/users/{target['id']}/reset-password")).json()[
        "password"
    ]

    body = await client.post(
        "/auth/login", json={"email": target["email"], "password": password}
    )
    assert body.status_code == 200

    async with session_factory() as session:
        stored = await session.get(User, target["id"])
    assert stored is not None
    assert verify_password(password, stored.password_hash)
    assert not verify_password(OLD_PASSWORD, stored.password_hash)
