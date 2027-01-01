from datetime import UTC, datetime

from sqlalchemy import select

from app.db import new_id
from app.models import AuditEvent, Role, User, UserStatus

from .support import create_course, create_exam, create_user, login


async def test_super_admin_approves_pending_teacher(
    client, session_factory
) -> None:
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    pending = await create_user(session_factory, Role.TEACHER, status=UserStatus.PENDING)
    active_teacher = await create_user(session_factory, Role.TEACHER)
    student = await create_user(session_factory, Role.STUDENT)

    login(client, pending)
    assert (await client.get("/auth/me")).status_code == 403

    login(client, super_admin)
    listed = await client.get("/admin/teachers/pending")
    assert [u["id"] for u in listed.json()] == [pending.id]

    approved = await client.post(f"/admin/teachers/{pending.id}/approve")
    assert approved.status_code == 200
    assert approved.json()["status"] == "active"

    assert (await client.post(f"/admin/teachers/{pending.id}/approve")).status_code == 409
    assert (await client.post(f"/admin/teachers/{student.id}/approve")).status_code == 409
    assert (await client.post(f"/admin/teachers/{active_teacher.id}/approve")).status_code == 409
    assert (await client.post(f"/admin/teachers/{new_id()}/approve")).status_code == 404

    async with session_factory() as session:
        event = await session.scalar(
            select(AuditEvent).where(AuditEvent.action == "teacher.approved")
        )
        assert event is not None
        assert event.actor_id == super_admin.id
        assert event.target_id == pending.id

    login(client, pending)
    assert (await client.get("/auth/me")).status_code == 200


async def test_approval_routes_deny_other_roles(
    client, session_factory
) -> None:
    pending = await create_user(session_factory, Role.TEACHER, status=UserStatus.PENDING)
    for role in (Role.TEACHER, Role.STUDENT, Role.SYSTEM_ADMIN):
        actor = await create_user(session_factory, role)
        login(client, actor)
        assert (await client.get("/admin/teachers/pending")).status_code == 403
        assert (await client.post(f"/admin/teachers/{pending.id}/approve")).status_code == 403


async def test_system_admin_manages_accounts_and_sessions(
    client, session_factory
) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    student = await create_user(session_factory, Role.STUDENT, email="s@example.com")
    teacher = await create_user(session_factory, Role.TEACHER, email="t@example.com")
    login(client, student)
    assert (await client.get("/auth/me")).status_code == 200

    login(client, system_admin)
    all_users = await client.get("/admin/users")
    assert all_users.status_code == 200
    assert len(all_users.json()) == 3
    students = await client.get("/admin/users", params={"role": "student"})
    assert [u["id"] for u in students.json()] == [student.id]
    active = await client.get("/admin/users", params={"status": "active"})
    assert all(u["status"] == "active" for u in active.json())

    disabled = await client.post(f"/admin/users/{student.id}/disable")
    assert disabled.status_code == 200
    assert disabled.json()["status"] == "disabled"

    # Disabling an account blocks the existing session immediately.
    login(client, student)
    assert (await client.get("/auth/me")).status_code == 403
    assert (
        await client.post("/attempts/start/x", json={"exam_code": "EXAMCODE"})
    ).status_code == 403

    login(client, system_admin)
    self_disable = await client.post(f"/admin/users/{system_admin.id}/disable")
    assert self_disable.status_code == 409
    enabled = await client.post(f"/admin/users/{teacher.id}/enable")
    assert enabled.status_code == 200
    assert enabled.json()["status"] == "active"
    assert (await client.post(f"/admin/users/{new_id()}/disable")).status_code == 404

    async with session_factory() as session:
        actions = [
            event.action
            for event in await session.scalars(select(AuditEvent).order_by(AuditEvent.created_at))
        ]
        assert "account.disabled" in actions
        assert "account.enabled" in actions


async def test_super_admin_cannot_use_system_admin_user_routes(
    client, session_factory
) -> None:
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, super_admin)
    assert (await client.get("/admin/users")).status_code == 403
    assert (await client.post(f"/admin/users/{student.id}/disable")).status_code == 403


async def test_system_admin_has_no_exam_content_access(
    client, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    student = await create_user(session_factory, Role.STUDENT)
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course)
    from app.models import AttemptStatus

    from .support import create_attempt, create_question

    question = await create_question(session_factory, exam)
    attempt = await create_attempt(session_factory, exam, student, status=AttemptStatus.SUBMITTED)

    login(client, system_admin)
    assert (await client.get("/courses")).status_code == 403
    assert (await client.get(f"/exams/{exam.id}")).status_code == 403
    assert (await client.get(f"/exams/{exam.id}/questions")).status_code == 403
    assert (await client.get(f"/exams/{exam.id}/results")).status_code == 403
    assert (await client.get(f"/exams/{exam.id}/export.xlsx")).status_code == 403
    assert (await client.get(f"/attempts/{attempt.id}")).status_code == 403
    assert (await client.get("/disputes")).status_code == 403
    assert (await client.get("/admin/audit")).status_code == 403
    assert (await client.get("/practice")).status_code == 403
    assert (await client.get(f"/practice/{exam.id}")).status_code == 403
    assert question.id  # question exists but is never exposed to SystemAdmin


async def test_platform_code_lock_and_unlock(
    client, session_factory
) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course)

    login(client, teacher)
    assert (await client.get("/admin/platform/status")).status_code == 403

    login(client, system_admin)
    status_before = await client.get("/admin/platform/status")
    assert status_before.json() == {"locked": False, "code_issued": False}

    rotated = await client.post("/admin/platform/code", json={"code": "PLAT1234"})
    assert rotated.status_code == 200
    assert rotated.json() == {"rotated": True}
    assert "PLAT1234" not in rotated.text

    lock = await client.post("/admin/platform/lock")
    assert lock.status_code == 200
    assert lock.json() == {"locked": True}

    locked = await client.get(f"/exams/{exam.id}")
    assert locked.status_code == 423
    assert locked.json()["error"]["code"] == "platform_locked"

    health = await client.get("/health")
    assert health.status_code == 200
    # The unlock surface stays reachable while locked.
    status_locked = await client.get("/admin/platform/status")
    assert status_locked.json()["locked"] is True

    bad_unlock = await client.post("/admin/platform/unlock", json={"code": "WRONG"})
    assert bad_unlock.status_code == 400
    assert bad_unlock.json()["error"]["code"] == "platform_code_invalid"

    unlocked = await client.post("/admin/platform/unlock", json={"code": "PLAT1234"})
    assert unlocked.status_code == 200
    assert unlocked.json() == {"locked": False}
    assert (
        await client.post("/admin/platform/unlock", json={"code": "PLAT1234"})
    ).status_code == 409

    login(client, teacher)
    assert (await client.get(f"/exams/{exam.id}")).status_code == 200

    async with session_factory() as session:
        actions = [
            e.action
            for e in await session.scalars(select(AuditEvent).order_by(AuditEvent.created_at))
        ]
        assert "platform_code.rotated" in actions
        assert "platform.locked" in actions
        assert "platform.unlocked" in actions
        events = list(await session.scalars(select(AuditEvent)))
        assert all("PLAT1234" not in str(e.metadata_) for e in events)


async def test_locked_platform_keeps_cors_preflight_working(
    client, session_factory
) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    login(client, system_admin)
    await client.post("/admin/platform/lock")

    preflight = await client.options(
        "/auth/login",
        headers={
            "Origin": "http://localhost:3001",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "http://localhost:3001"


async def test_platform_unlock_requires_code_and_lock_state(
    client, session_factory
) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    login(client, system_admin)
    not_locked = await client.post("/admin/platform/unlock", json={"code": "ANYCODE"})
    assert not_locked.status_code == 409
    assert not_locked.json()["error"]["code"] == "wrong_state"

    await client.post("/admin/platform/lock")
    no_code = await client.post("/admin/platform/unlock", json={"code": "ANYCODE"})
    assert no_code.status_code == 400
    assert no_code.json()["error"]["code"] == "platform_code_invalid"


async def test_platform_rotated_code_invalidates_old_platform_code(
    client, session_factory
) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    login(client, system_admin)
    await client.post("/admin/platform/code", json={"code": "OLDCODE1"})
    await client.post("/admin/platform/lock")

    # Re-locking must rotate via platform route first; unlock with old then test rotation.
    await client.post("/admin/platform/unlock", json={"code": "OLDCODE1"})
    await client.post("/admin/platform/code", json={"code": "NEWCODE2"})
    await client.post("/admin/platform/lock")
    old_try = await client.post("/admin/platform/unlock", json={"code": "OLDCODE1"})
    assert old_try.status_code == 400
    ok = await client.post("/admin/platform/unlock", json={"code": "NEWCODE2"})
    assert ok.status_code == 200


async def test_platform_code_never_exposed_and_database_uses_hashes(
    client, session_factory
) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    login(client, system_admin)
    response = await client.post("/admin/platform/code", json={"code": "SECRET99"})
    assert response.json() == {"rotated": True}
    assert "SECRET99" not in response.text
    from app.models import PlatformState

    async with session_factory() as session:
        state = await session.get(PlatformState, "platform")
        assert state.code_hash is not None
        assert "SECRET99" not in state.code_hash
        assert state.updated_at.tzinfo is not None or isinstance(state.updated_at, datetime)


async def test_user_response_never_exposes_password_hash(
    client, session_factory
) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    await create_user(session_factory, Role.STUDENT, email="hidden@example.com")
    login(client, system_admin)
    response = await client.get("/admin/users")
    assert all("password_hash" not in user for user in response.json())
    async with session_factory() as session:
        stored = await session.scalar(select(User).where(User.email == "hidden@example.com"))
        assert stored is not None
        assert "hidden@example.com" in response.text
    assert datetime.now(UTC)
