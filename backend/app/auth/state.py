import base64
import hashlib
import hmac
import json
import time

from app.errors import AppError

STATE_TTL_SECONDS = 600


def _invalid_state() -> AppError:
    return AppError(400, "validation_error", "Invalid or expired authentication state")


def encode_state(role: str, secret: str, *, ttl_seconds: int = STATE_TTL_SECONDS) -> str:
    payload = {"role": role, "exp": int(time.time()) + ttl_seconds}
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    body = base64.urlsafe_b64encode(raw).decode().rstrip("=")
    signature = hmac.new(secret.encode(), body.encode(), hashlib.sha256).hexdigest()
    return f"{body}.{signature}"


def decode_state(state: str | None, secret: str) -> str:
    if not state or "." not in state:
        raise _invalid_state()
    body, signature = state.rsplit(".", 1)
    expected = hmac.new(secret.encode(), body.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, expected):
        raise _invalid_state()
    try:
        padded = body + "=" * (-len(body) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded))
    except (ValueError, json.JSONDecodeError):
        raise _invalid_state() from None
    role = payload.get("role")
    exp = payload.get("exp")
    if not isinstance(role, str) or not isinstance(exp, int) or exp < int(time.time()):
        raise _invalid_state()
    return role
