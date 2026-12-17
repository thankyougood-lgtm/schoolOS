from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.base import AuthService
from app.auth.workos_service import WorkOSAuthService
from app.config import Settings
from app.errors import AppError
from app.models import Role, User, UserStatus


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    session_factory = request.app.state.session_factory
    async with session_factory() as session:
        yield session


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_auth_service(request: Request) -> AuthService:
    service: AuthService | None = request.app.state.auth_service
    if service is None:
        service = WorkOSAuthService(request.app.state.settings)
        request.app.state.auth_service = service
    return service


DbDep = Annotated[AsyncSession, Depends(get_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


async def get_current_user(
    request: Request,
    db: DbDep,
    auth_service: AuthServiceDep,
    settings: SettingsDep,
) -> User:
    sealed_session = request.cookies.get(settings.session_cookie_name)
    if not sealed_session:
        raise AppError(401, "unauthorized", "Authentication required")

    identity = auth_service.authenticate_session(sealed_session)
    if identity is None:
        raise AppError(401, "unauthorized", "Invalid or expired session")

    user = await db.scalar(select(User).where(User.google_sub == identity.id))
    if user is None:
        raise AppError(401, "unauthorized", "Account is not registered")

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
