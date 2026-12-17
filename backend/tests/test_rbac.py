from typing import Annotated

from fastapi import Depends
from httpx import ASGITransport, AsyncClient

from app.auth.dependencies import get_current_user, require_roles
from app.db import new_id
from app.models import Role, User, UserStatus


def _user(role: Role) -> User:
    return User(
        id=new_id(),
        email="user@example.com",
        google_sub="sub_1",
        role=role.value,
        status=UserStatus.ACTIVE.value,
    )


async def test_role_guard_allows_permitted_role(app) -> None:
    async def admin_route(user: Annotated[User, Depends(require_roles(Role.SUPER_ADMIN))]):
        return {"user_id": user.id}

    app.add_api_route("/_test/admin", admin_route)
    app.dependency_overrides[get_current_user] = lambda: _user(Role.SUPER_ADMIN)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as c:
        response = await c.get("/_test/admin")

    assert response.status_code == 200
    assert response.json()["user_id"]


async def test_role_guard_blocks_other_roles(app) -> None:
    async def admin_route(user: Annotated[User, Depends(require_roles(Role.SUPER_ADMIN))]):
        return {"user_id": user.id}

    app.add_api_route("/_test/admin", admin_route)
    app.dependency_overrides[get_current_user] = lambda: _user(Role.TEACHER)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as c:
        response = await c.get("/_test/admin")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"
