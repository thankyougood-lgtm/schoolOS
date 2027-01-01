from httpx import AsyncClient


async def test_health_returns_ok_and_server_time(client: AsyncClient) -> None:
    response = await client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "server_time" in body


async def test_unknown_route_uses_error_envelope(client: AsyncClient) -> None:
    response = await client.get("/does-not-exist")

    assert response.status_code == 404
    error = response.json()["error"]
    assert error["code"] == "not_found"
    assert error["message"]


async def test_validation_error_uses_error_envelope(client: AsyncClient) -> None:
    response = await client.post("/auth/login", json={"email": "not-an-email"})

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert error["message"]


async def test_api_responses_have_security_headers(client: AsyncClient) -> None:
    response = await client.get("/health")

    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]


async def test_auth_responses_are_not_cached(client: AsyncClient) -> None:
    response = await client.post(
        "/auth/login", json={"email": "ada@example.com", "password": "wrong-password"}
    )

    assert response.headers["cache-control"] == "no-store"


async def test_oversized_request_body_is_rejected(client: AsyncClient) -> None:
    response = await client.post(
        "/auth/login",
        content=b"x" * 1_000_001,
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 413
    assert response.json()["error"]["code"] == "payload_too_large"
