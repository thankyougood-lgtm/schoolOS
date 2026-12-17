from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class WorkOSUser:
    id: str
    email: str


@dataclass(frozen=True)
class WorkOSAuthResult:
    user: WorkOSUser
    sealed_session: str


class AuthService(Protocol):
    def get_authorization_url(self, redirect_uri: str, state: str) -> str: ...

    def authenticate_with_code(self, code: str) -> WorkOSAuthResult: ...

    def authenticate_session(self, sealed_session: str) -> WorkOSUser | None: ...
