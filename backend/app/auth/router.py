from fastapi import APIRouter
from fastapi.responses import JSONResponse, RedirectResponse, Response
from sqlalchemy import select

from app.auth.base import WorkOSUser
from app.auth.dependencies import AuthServiceDep, CurrentUser, DbDep, SettingsDep
from app.auth.state import decode_state, encode_state
from app.errors import AppError
from app.models import Role, User, UserStatus
from app.schemas import UserResponse

router = APIRouter(prefix="/auth", tags=["auth"])

SELF_REGISTER_ROLES = {Role.STUDENT, Role.TEACHER}


@router.get("/login")
async def login(
    auth_service: AuthServiceDep,
    settings: SettingsDep,
    role: Role = Role.STUDENT,
) -> RedirectResponse:
    if role not in SELF_REGISTER_ROLES:
        raise AppError(403, "forbidden", "This role cannot self-register")

    state = encode_state(role.value, settings.workos_cookie_password)
    url = auth_service.get_authorization_url(settings.workos_redirect_uri, state)
    return RedirectResponse(url=url, status_code=302)


@router.get("/callback")
async def callback(
    db: DbDep,
    auth_service: AuthServiceDep,
    settings: SettingsDep,
    code: str | None = None,
    state: str | None = None,
) -> Response:
    if not code:
        raise AppError(400, "validation_error", "Missing authorization code")

    role_value = decode_state(state, settings.workos_cookie_password)
    try:
        role = Role(role_value)
    except ValueError:
        raise AppError(400, "validation_error", "Invalid authentication state") from None
    if role not in SELF_REGISTER_ROLES:
        raise AppError(403, "forbidden", "This role cannot self-register")

    try:
        result = auth_service.authenticate_with_code(code)
    except Exception:
        raise AppError(401, "unauthorized", "Authentication failed") from None

    identity: WorkOSUser = result.user
    user = await db.scalar(select(User).where(User.google_sub == identity.id))
    if user is None:
        user = User(
            email=identity.email,
            google_sub=identity.id,
            role=role.value,
            status=UserStatus.ACTIVE.value if role is Role.STUDENT else UserStatus.PENDING.value,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
    elif user.status == UserStatus.DISABLED.value:
        raise AppError(403, "forbidden", "Account is disabled")

    payload = UserResponse.model_validate(user).model_dump(mode="json")
    response = JSONResponse(content=payload)
    response.set_cookie(
        key=settings.session_cookie_name,
        value=result.sealed_session,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/",
    )
    return response


@router.get("/me", response_model=UserResponse)
async def me(user: CurrentUser) -> User:
    return user


@router.post("/logout")
async def logout(settings: SettingsDep) -> JSONResponse:
    response = JSONResponse(content={"status": "ok"})
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    return response
