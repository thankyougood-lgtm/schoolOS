import base64
import hashlib
import hmac
import json
import secrets
from datetime import UTC, datetime
from typing import Any


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def _sign(payload: str, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()


def issue_resumption_token(
    attempt_id: str,
    student_id: str,
    secret: str,
    ttl_seconds: int,
    now: datetime | None = None,
) -> str:
    issued = now or datetime.now(UTC)
    payload = {
        "attempt_id": attempt_id,
        "student_id": student_id,
        "exp": int(issued.timestamp()) + ttl_seconds,
    }
    encoded = _b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    return f"{encoded}.{_sign(encoded, secret)}"


def verify_resumption_token(
    token: str,
    secret: str,
    now: datetime | None = None,
) -> dict[str, Any] | None:
    try:
        encoded, signature = token.split(".", 1)
    except ValueError:
        return None
    if not hmac.compare_digest(signature, _sign(encoded, secret)):
        return None
    try:
        payload: dict[str, Any] = json.loads(_b64decode(encoded))
    except (ValueError, json.JSONDecodeError):
        return None
    current = (now or datetime.now(UTC)).timestamp()
    if not isinstance(payload.get("exp"), int) or payload["exp"] <= current:
        return None
    return payload


def issue_verification_token(doc_id: str, secret: str) -> str:
    signature = _sign(f"verification:{doc_id}", secret)
    return f"{doc_id}.{signature[:32]}"


def generate_verification_doc_id() -> str:
    return secrets.token_hex(16)
