from sqlalchemy import select

from app.db import new_id
from app.models import AuditEvent, Role, UserStatus

from .support import create_user, login


async def test_system_admin_verifies_later_admins(client, session_factory) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    pending_sys = await create_user(
        session_factory, Role.SYSTEM_ADMIN, status=UserStatus.PENDING
    )
    pending_super = await create_user(
        session_factory, Role.SUPER_ADMIN, status=UserStatus.PENDING
    )

    login(client, pending_sys)
    assert (await client.get("/auth/me")).status_code == 403

    login(client, system_admin)
    listed = await client.get("/admin/admins/pending")
    assert listed.status_code == 200
    assert {u["id"] for u in listed.json()} == {pending_sys.id, pending_super.id}

    approved = await client.post(f"/admin/admins/{pending_sys.id}/approve")
    assert approved.status_code == 200
    assert approved.json()["status"] == "active"

    rejected = await client.post(f"/admin/admins/{pending_super.id}/reject")
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "disabled"

    assert (await client.post(f"/admin/admins/{pending_sys.id}/approve")).status_code == 409
    assert (await client.post(f"/admin/admins/{new_id()}/approve")).status_code == 404

    async with session_factory() as session:
        actions = [event.action for event in await session.scalars(select(AuditEvent))]
    assert "admin.approved" in actions
    assert "admin.rejected" in actions

    login(client, pending_sys)
    assert (await client.get("/auth/me")).status_code == 200
    login(client, pending_super)
    assert (await client.get("/auth/me")).status_code == 403


async def test_admin_verification_is_system_admin_only(client, session_factory) -> None:
    pending = await create_user(
        session_factory, Role.SUPER_ADMIN, status=UserStatus.PENDING
    )
    for role in (Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN):
        actor = await create_user(session_factory, role)
        login(client, actor)
        assert (await client.get("/admin/admins/pending")).status_code == 403
        assert (await client.post(f"/admin/admins/{pending.id}/approve")).status_code == 403
        assert (await client.post(f"/admin/admins/{pending.id}/reject")).status_code == 403


async def test_admin_verification_rejects_non_admin_targets(client, session_factory) -> None:
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    pending_teacher = await create_user(
        session_factory, Role.TEACHER, status=UserStatus.PENDING
    )

    login(client, system_admin)
    assert (
        await client.post(f"/admin/admins/{pending_teacher.id}/approve")
    ).status_code == 409
