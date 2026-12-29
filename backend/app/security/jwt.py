"""Minimal HS256 JSON Web Token support using the standard library."""

import base64
import hashlib
import hmac
import json
import time
from typing import Any

_ALGORITHM = "HS256"


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def _sign(signing_input: str, secret: str) -> str:
    digest = hmac.new(
        secret.encode("utf-8"), signing_input.encode("utf-8"), hashlib.sha256
    ).digest()
    return _b64encode(digest)


def encode_token(claims: dict[str, Any], secret: str) -> str:
    header = _b64encode(
        json.dumps({"alg": _ALGORITHM, "typ": "JWT"}, separators=(",", ":")).encode("utf-8")
    )
    payload = _b64encode(json.dumps(claims, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header}.{payload}"
    return f"{signing_input}.{_sign(signing_input, secret)}"


def decode_token(token: str, secret: str, issuer: str | None = None) -> dict[str, Any] | None:
    try:
        header_text, payload_text, signature = token.split(".")
    except ValueError:
        return None

    signing_input = f"{header_text}.{payload_text}"
    if not hmac.compare_digest(signature, _sign(signing_input, secret)):
        return None

    try:
        header = json.loads(_b64decode(header_text))
        payload = json.loads(_b64decode(payload_text))
    except (ValueError, json.JSONDecodeError):
        return None

    if not isinstance(header, dict) or header.get("alg") != _ALGORITHM:
        return None
    if not isinstance(payload, dict):
        return None
    expiry = payload.get("exp")
    if not isinstance(expiry, int) or expiry <= int(time.time()):
        return None
    if issuer is not None and payload.get("iss") != issuer:
        return None
    return payload


def _issue_token(
    *,
    user_id: str,
    role: str,
    token_version: int,
    secret: str,
    issuer: str,
    token_type: str,
    ttl_seconds: int,
) -> str:
    now = int(time.time())
    return encode_token(
        {
            "sub": user_id,
            "role": role,
            "ver": token_version,
            "type": token_type,
            "iss": issuer,
            "iat": now,
            "exp": now + ttl_seconds,
        },
        secret,
    )


def create_access_token(
    *,
    user_id: str,
    role: str,
    token_version: int,
    secret: str,
    issuer: str = "schoolos",
    ttl_seconds: int = 900,
) -> str:
    return _issue_token(
        user_id=user_id,
        role=role,
        token_version=token_version,
        secret=secret,
        issuer=issuer,
        token_type="access",
        ttl_seconds=ttl_seconds,
    )


def create_refresh_token(
    *,
    user_id: str,
    role: str,
    token_version: int,
    secret: str,
    issuer: str = "schoolos",
    ttl_seconds: int = 604800,
) -> str:
    return _issue_token(
        user_id=user_id,
        role=role,
        token_version=token_version,
        secret=secret,
        issuer=issuer,
        token_type="refresh",
        ttl_seconds=ttl_seconds,
    )
