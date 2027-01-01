import time

from fastapi import APIRouter, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import CurrentUser, DbDep, SettingsDep
from app.config import Settings
from app.errors import AppError
from app.models import Role, User, UserStatus
from app.schemas import (
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.security.jwt import create_access_token, create_refresh_token, decode_token
from app.security.passwords import hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

SELF_REGISTER_ROLES = {Role.STUDENT, Role.TEACHER, Role.SUPER_ADMIN, Role.SYSTEM_ADMIN}


async def _has_active_system_admin(db: AsyncSession) -> bool:
    count = await db.scalar(
        select(func.count())
        .select_from(User)
        .where(
            User.role == Role.SYSTEM_ADMIN.value,
            User.status == UserStatus.ACTIVE.value,
        )
    )
    return bool(count)


async def _initial_status(db: AsyncSession, role: Role) -> UserStatus:
    if role is Role.STUDENT:
        return UserStatus.ACTIVE
    if role is Role.TEACHER:
        # A SuperAdmin approves teachers later.
        return UserStatus.PENDING
    if role is Role.SYSTEM_ADMIN:
        # The first SysAdmin opens the system and needs no verifier. Every
        # later SysAdmin must be verified by an existing active SysAdmin.
        if await _has_active_system_admin(db):
            return UserStatus.PENDING
        return UserStatus.ACTIVE
    # SuperAdmins always need an existing SysAdmin to verify them.
    if not await _has_active_system_admin(db):
        raise AppError(
            409,
            "wrong_state",
            "No system admin exists yet to verify this registration",
        )
    return UserStatus.PENDING


def _token_pair(user: User, settings: Settings) -> TokenResponse:
    token_version = user.token_version or 0
    access_token = create_access_token(
        user_id=user.id,
        role=user.role,
        token_version=token_version,
        secret=settings.jwt_secret,
        issuer=settings.jwt_issuer,
        ttl_seconds=settings.access_token_ttl_seconds,
    )
    refresh_token = create_refresh_token(
        user_id=user.id,
        role=user.role,
        token_version=token_version,
        secret=settings.jwt_secret,
        issuer=settings.jwt_issuer,
        ttl_seconds=settings.refresh_token_ttl_seconds,
    )
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=settings.access_token_ttl_seconds,
        user=UserResponse.model_validate(user),
    )


def _ensure_login_allowed(user: User) -> None:
    if user.status == UserStatus.DISABLED.value:
        raise AppError(403, "forbidden", "Account is disabled")
    if user.status != UserStatus.ACTIVE.value:
        raise AppError(403, "forbidden", "Account is pending approval")


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, db: DbDep, settings: SettingsDep) -> User:
    if body.role not in SELF_REGISTER_ROLES:
        raise AppError(403, "forbidden", "This role cannot self-register")
    if len(body.password) < settings.password_min_length:
        raise AppError(
            400,
            "validation_error",
            f"Password must be at least {settings.password_min_length} characters",
        )

    email = str(body.email).strip().lower()
    existing = await db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise AppError(409, "email_taken", "An account with that email already exists")

    initial_status = await _initial_status(db, body.role)
    # Only keep the profile fields that belong to the selected role.
    profile: dict[str, object] = {}
    if body.role is Role.STUDENT:
        profile = {
            "date_of_birth": body.date_of_birth,
            "grade": body.grade,
            "section": body.section,
            "guardian_name": body.guardian_name.strip(),
            "guardian_phone": body.guardian_phone.strip(),
        }
    elif body.role is Role.TEACHER:
        profile = {"father_name": body.father_name.strip()}

    user = User(
        email=email,
        full_name=body.full_name.strip(),
        phone=body.phone.strip(),
        password_hash=hash_password(body.password),
        role=body.role.value,
        status=initial_status.value,
        **profile,
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise AppError(409, "email_taken", "An account with that email already exists") from None
    await db.refresh(user)
    return user


def _login_limiter(request: Request) -> dict[tuple[str, str], list[float]]:
    limiter = getattr(request.app.state, "login_failures", None)
    if limiter is None:
        limiter = {}
        request.app.state.login_failures = limiter
    return limiter


@router.post("/login", response_model=TokenResponse)
async def login(
    body: LoginRequest,
    request: Request,
    db: DbDep,
    settings: SettingsDep,
) -> TokenResponse:
    email = str(body.email).strip().lower()
    client = request.client.host if request.client else "unknown"
    key = (client, email)
    limiter = _login_limiter(request)
    window_start = time.monotonic() - settings.login_lock_minutes * 60
    recent = [stamp for stamp in limiter.get(key, []) if stamp > window_start]
    if len(recent) >= settings.login_max_failures:
        limiter[key] = recent
        raise AppError(
            429,
            "too_many_attempts",
            "Too many failed sign-in attempts. Try again later.",
        )

    user = await db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(body.password, user.password_hash):
        limiter[key] = [*recent, time.monotonic()]
        raise AppError(401, "unauthorized", "Invalid email or password")

    limiter.pop(key, None)
    _ensure_login_allowed(user)
    return _token_pair(user, settings)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(body: RefreshRequest, db: DbDep, settings: SettingsDep) -> TokenResponse:
    payload = decode_token(body.refresh_token, settings.jwt_secret, settings.jwt_issuer)
    if payload is None or payload.get("type") != "refresh":
        raise AppError(401, "unauthorized", "Invalid or expired refresh token")

    user = await db.get(User, payload.get("sub"))
    if user is None or int(payload.get("ver", -1)) != (user.token_version or 0):
        raise AppError(401, "unauthorized", "Invalid or expired refresh token")

    _ensure_login_allowed(user)
    return _token_pair(user, settings)


@router.get("/me", response_model=UserResponse)
async def me(user: CurrentUser) -> User:
    return user


@router.post("/logout")
async def logout(user: CurrentUser, db: DbDep) -> dict[str, str]:
    # Bump the version so every access and refresh token issued before now fails.
    user.token_version = (user.token_version or 0) + 1
    await db.commit()
    return {"status": "ok"}
