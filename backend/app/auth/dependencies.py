from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.errors import AppError
from app.models import Role, User, UserStatus
from app.security.jwt import decode_token


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    session_factory = request.app.state.session_factory
    async with session_factory() as session:
        yield session


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


DbDep = Annotated[AsyncSession, Depends(get_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]


def _bearer_token(request: Request) -> str:
    authorization = request.headers.get("Authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AppError(401, "unauthorized", "Authentication required")
    return token.strip()


async def get_current_user(request: Request, db: DbDep, settings: SettingsDep) -> User:
    payload = decode_token(
        _bearer_token(request), settings.jwt_secret, settings.jwt_issuer
    )
    if payload is None or payload.get("type") != "access":
        raise AppError(401, "unauthorized", "Invalid or expired token")

    user_id = payload.get("sub")
    user = await db.get(User, user_id) if isinstance(user_id, str) else None
    if user is None:
        raise AppError(401, "unauthorized", "Account is not registered")

    if int(payload.get("ver", -1)) != (user.token_version or 0):
        raise AppError(401, "unauthorized", "Invalid or expired token")

    if user.status == UserStatus.DISABLED.value:
        raise AppError(403, "forbidden", "Account is disabled")
    if user.status != UserStatus.ACTIVE.value:
        raise AppError(403, "forbidden", "Account is pending approval")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: Role) -> Callable[..., Awaitable[User]]:
    async def dependency(user: CurrentUser) -> User:
        if user.role not in {role.value for role in roles}:
            raise AppError(403, "forbidden", "Insufficient permissions")
        return user

    return dependency


StudentUser = Annotated[User, Depends(require_roles(Role.STUDENT))]
TeacherUser = Annotated[User, Depends(require_roles(Role.TEACHER))]
TeacherOrSuperUser = Annotated[User, Depends(require_roles(Role.TEACHER, Role.SUPER_ADMIN))]
SuperAdminUser = Annotated[User, Depends(require_roles(Role.SUPER_ADMIN))]
SystemAdminUser = Annotated[User, Depends(require_roles(Role.SYSTEM_ADMIN))]
AdminViewerUser = Annotated[User, Depends(require_roles(Role.SUPER_ADMIN, Role.SYSTEM_ADMIN))]
