from typing import Any, cast

from workos import WorkOSClient
from workos.session import seal_session_from_auth_response

from app.auth.base import WorkOSAuthResult, WorkOSUser
from app.config import Settings


class WorkOSAuthService:
    """Adapter around the WorkOS AuthKit SDK."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client = WorkOSClient(
            api_key=settings.workos_api_key,
            client_id=settings.workos_client_id,
        )

    def get_authorization_url(self, redirect_uri: str, state: str) -> str:
        return str(
            self._client.user_management.get_authorization_url(
                provider="authkit",
                redirect_uri=redirect_uri,
                state=state,
            )
        )

    def authenticate_with_code(self, code: str) -> WorkOSAuthResult:
        response = self._client.user_management.authenticate_with_code(code=code)
        user = cast(Any, response.user)
        sealed_session = seal_session_from_auth_response(
            access_token=response.access_token,
            refresh_token=response.refresh_token,
            user=response.user.to_dict(),
            impersonator=(response.impersonator.to_dict() if response.impersonator else None),
            cookie_password=self._settings.workos_cookie_password,
        )
        return WorkOSAuthResult(
            user=WorkOSUser(id=str(user.id), email=str(user.email)),
            sealed_session=sealed_session,
        )

    def authenticate_session(self, sealed_session: str) -> WorkOSUser | None:
        try:
            session = self._client.user_management.load_sealed_session(
                session_data=sealed_session,
                cookie_password=self._settings.workos_cookie_password,
            )
            result = cast(Any, session.authenticate())
        except Exception:
            return None
        if not result.authenticated:
            return None
        user = result.user
        if not isinstance(user, dict) or not user.get("id") or not user.get("email"):
            return None
        return WorkOSUser(id=str(user["id"]), email=str(user["email"]))
