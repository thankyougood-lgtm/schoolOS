from typing import Annotated, Any

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.audit import record_audit
from app.auth.dependencies import DbDep, SuperAdminUser, SystemAdminUser
from app.db import utcnow
from app.errors import AppError
from app.exams.access import to_iso
from app.models import PlatformState, Role, User, UserStatus
from app.schemas import (
    AdminUserCreate,
    AdminUserCreated,
    PasswordResetResponse,
    PlatformCodeRequest,
    PlatformUnlockRequest,
    UserResponse,
)
from app.security.codes import generate_code, hash_code, verify_code
from app.security.passwords import generate_password, hash_password

router = APIRouter(prefix="/admin", tags=["admin"])

ADMIN_ROLES = {Role.SUPER_ADMIN.value, Role.SYSTEM_ADMIN.value}


@router.get("/admins/pending", response_model=list[UserResponse])
async def pending_admins(db: DbDep, user: SystemAdminUser) -> list[User]:
    return list(
        await db.scalars(
            select(User)
            .where(
                User.role.in_(ADMIN_ROLES),
                User.status == UserStatus.PENDING.value,
            )
            .order_by(User.email)
        )
    )


async def _get_pending_admin(db: DbDep, user_id: str) -> User:
    target = await db.get(User, user_id)
    if target is None:
        raise AppError(404, "not_found", "User not found")
    if target.role not in ADMIN_ROLES:
        raise AppError(409, "wrong_state", "Only admin accounts can be verified here")
    if target.status != UserStatus.PENDING.value:
        raise AppError(409, "wrong_state", "Account is not pending verification")
    return target


@router.post("/admins/{user_id}/approve", response_model=UserResponse)
async def approve_admin(user_id: str, db: DbDep, user: SystemAdminUser) -> User:
    target = await _get_pending_admin(db, user_id)
    target.status = UserStatus.ACTIVE.value
    record_audit(
        db,
        actor_id=user.id,
        action="admin.approved",
        target_type="user",
        target_id=target.id,
        metadata={"user_id": target.id, "role": target.role},
    )
    await db.commit()
    await db.refresh(target)
    return target


@router.post("/admins/{user_id}/reject", response_model=UserResponse)
async def reject_admin(user_id: str, db: DbDep, user: SystemAdminUser) -> User:
    target = await _get_pending_admin(db, user_id)
    target.status = UserStatus.DISABLED.value
    record_audit(
        db,
        actor_id=user.id,
        action="admin.rejected",
        target_type="user",
        target_id=target.id,
        metadata={"user_id": target.id, "role": target.role},
    )
    await db.commit()
    await db.refresh(target)
    return target


@router.get("/students", response_model=list[UserResponse])
async def list_students(db: DbDep, user: SuperAdminUser) -> list[User]:
    return list(
        await db.scalars(
            select(User).where(User.role == Role.STUDENT.value).order_by(User.created_at)
        )
    )


@router.get("/teachers/pending", response_model=list[UserResponse])
async def pending_teachers(db: DbDep, user: SuperAdminUser) -> list[User]:
    return list(
        await db.scalars(
            select(User)
            .where(
                User.role == Role.TEACHER.value,
                User.status == UserStatus.PENDING.value,
            )
            .order_by(User.email)
        )
    )


@router.post("/teachers/{user_id}/approve", response_model=UserResponse)
async def approve_teacher(user_id: str, db: DbDep, user: SuperAdminUser) -> User:
    teacher = await db.get(User, user_id)
    if teacher is None:
        raise AppError(404, "not_found", "User not found")
    if teacher.role != Role.TEACHER.value:
        raise AppError(409, "wrong_state", "Only teachers can be approved")
    if teacher.status != UserStatus.PENDING.value:
        raise AppError(409, "wrong_state", "Teacher is not pending approval")
    teacher.status = UserStatus.ACTIVE.value
    record_audit(
        db,
        actor_id=user.id,
        action="teacher.approved",
        target_type="user",
        target_id=teacher.id,
        metadata={"user_id": teacher.id},
    )
    await db.commit()
    await db.refresh(teacher)
    return teacher


@router.get("/users", response_model=list[UserResponse])
async def list_users(
    db: DbDep,
    user: SystemAdminUser,
    role: Annotated[Role | None, Query()] = None,
    status: Annotated[UserStatus | None, Query()] = None,
) -> list[User]:
    query = select(User).order_by(User.created_at)
    if role is not None:
        query = query.where(User.role == role.value)
    if status is not None:
        query = query.where(User.status == status.value)
    return list(await db.scalars(query))


@router.post("/users", response_model=AdminUserCreated, status_code=201)
async def create_user(
    body: AdminUserCreate, db: DbDep, user: SystemAdminUser
) -> AdminUserCreated:
    email = str(body.email).strip().lower()
    existing = await db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise AppError(409, "email_taken", "An account with that email already exists")
    password = generate_password()
    target = User(
        email=email,
        full_name=body.full_name.strip(),
        phone=body.phone.strip(),
        password_hash=hash_password(password),
        role=body.role.value,
        status=UserStatus.ACTIVE.value,
    )
    db.add(target)
    await db.flush()
    record_audit(
        db,
        actor_id=user.id,
        action="user.created",
        target_type="user",
        target_id=target.id,
        metadata={"user_id": target.id, "role": target.role},
    )
    await db.commit()
    await db.refresh(target)
    return AdminUserCreated(user=UserResponse.model_validate(target), password=password)


@router.post("/users/{user_id}/disable", response_model=UserResponse)
async def disable_user(user_id: str, db: DbDep, user: SystemAdminUser) -> User:
    target = await db.get(User, user_id)
    if target is None:
        raise AppError(404, "not_found", "User not found")
    if target.id == user.id:
        raise AppError(409, "wrong_state", "You cannot disable your own account")
    target.status = UserStatus.DISABLED.value
    record_audit(
        db,
        actor_id=user.id,
        action="account.disabled",
        target_type="user",
        target_id=target.id,
        metadata={"user_id": target.id},
    )
    await db.commit()
    await db.refresh(target)
    return target


@router.post("/users/{user_id}/enable", response_model=UserResponse)
async def enable_user(user_id: str, db: DbDep, user: SystemAdminUser) -> User:
    target = await db.get(User, user_id)
    if target is None:
        raise AppError(404, "not_found", "User not found")
    target.status = UserStatus.ACTIVE.value
    record_audit(
        db,
        actor_id=user.id,
        action="account.enabled",
        target_type="user",
        target_id=target.id,
        metadata={"user_id": target.id},
    )
    await db.commit()
    await db.refresh(target)
    return target


@router.post("/users/{user_id}/reset-password", response_model=PasswordResetResponse)
async def reset_user_password(
    user_id: str, db: DbDep, user: SystemAdminUser
) -> PasswordResetResponse:
    target = await db.get(User, user_id)
    if target is None:
        raise AppError(404, "not_found", "User not found")
    password = generate_password()
    target.password_hash = hash_password(password)
    # Every session opened with the old password stops working.
    target.token_version = (target.token_version or 0) + 1
    record_audit(
        db,
        actor_id=user.id,
        action="user.password_reset",
        target_type="user",
        target_id=target.id,
        metadata={"user_id": target.id},
    )
    await db.commit()
    return PasswordResetResponse(password=password)


async def _get_platform_state(db: DbDep) -> PlatformState | None:
    return await db.get(PlatformState, "platform")


@router.get("/platform/status")
async def platform_status(db: DbDep, user: SystemAdminUser) -> dict[str, bool]:
    state = await _get_platform_state(db)
    return {
        "locked": bool(state.locked) if state else False,
        "code_issued": bool(state.code_hash) if state else False,
    }


@router.post("/platform/code")
async def rotate_platform_code(
    db: DbDep,
    user: SystemAdminUser,
    body: PlatformCodeRequest | None = None,
) -> dict[str, bool]:
    state = await _get_platform_state(db)
    if state is None:
        state = PlatformState(id="platform", locked=False, updated_at=utcnow())
        db.add(state)
    code = body.code if body and body.code else generate_code()
    state.code_hash = hash_code(code)
    state.updated_at = utcnow()
    record_audit(
        db,
        actor_id=user.id,
        action="platform_code.rotated",
        target_type="platform",
        target_id="platform",
        metadata={},
    )
    await db.commit()
    return {"rotated": True}


@router.post("/platform/lock")
async def lock_platform(db: DbDep, user: SystemAdminUser) -> dict[str, bool]:
    state = await _get_platform_state(db)
    if state is None:
        state = PlatformState(id="platform", locked=False, updated_at=utcnow())
        db.add(state)
    state.locked = True
    state.updated_at = utcnow()
    record_audit(
        db,
        actor_id=user.id,
        action="platform.locked",
        target_type="platform",
        target_id="platform",
        metadata={},
    )
    await db.commit()
    return {"locked": True}


@router.post("/platform/unlock")
async def unlock_platform(
    body: PlatformUnlockRequest,
    db: DbDep,
    user: SystemAdminUser,
) -> dict[str, bool]:
    state = await _get_platform_state(db)
    if state is None or not state.locked:
        raise AppError(409, "wrong_state", "Platform is not locked")
    if not verify_code(body.code, state.code_hash):
        raise AppError(400, "platform_code_invalid", "Invalid platform code")
    state.locked = False
    state.updated_at = utcnow()
    record_audit(
        db,
        actor_id=user.id,
        action="platform.unlocked",
        target_type="platform",
        target_id="platform",
        metadata={},
    )
    await db.commit()
    return {"locked": False}


@router.get("/audit")
async def list_audit_events(
    db: DbDep,
    user: SuperAdminUser,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[dict[str, Any]]:
    from app.models import AuditEvent

    events = list(
        await db.scalars(select(AuditEvent).order_by(AuditEvent.created_at.desc()).limit(limit))
    )
    return [
        {
            "id": event.id,
            "actor_id": event.actor_id,
            "action": event.action,
            "target_type": event.target_type,
            "target_id": event.target_id,
            "metadata": event.metadata_,
            "created_at": to_iso(event.created_at),
        }
        for event in events
    ]
