import base64
import hashlib
import hmac

from cryptography.fernet import Fernet, InvalidToken

_KEY_DOMAIN = b"schoolos:code-encryption:v1"


def _fernet(secret: str) -> Fernet:
    # Derive a 32-byte key from APP_SECRET with HMAC-SHA256 as a KDF so the
    # Fernet key is domain-separated from other uses of the same secret.
    key = hmac.new(secret.encode("utf-8"), _KEY_DOMAIN, hashlib.sha256).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_code(code: str, secret: str) -> str:
    return _fernet(secret).encrypt(code.encode("utf-8")).decode("ascii")


def decrypt_code(token: str | None, secret: str) -> str | None:
    if not token:
        return None
    try:
        return _fernet(secret).decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return None
