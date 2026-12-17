from datetime import UTC, datetime, timedelta

from app.security.codes import generate_code, hash_code, verify_code
from app.security.tokens import (
    issue_resumption_token,
    issue_verification_token,
    verify_resumption_token,
)


def test_code_hashing_is_salted_and_verifiable() -> None:
    first = hash_code("EXAMCODE")
    second = hash_code("EXAMCODE")
    assert first != second
    assert "EXAMCODE" not in first
    assert verify_code("EXAMCODE", first)
    assert verify_code("EXAMCODE", second)
    assert not verify_code("examcode", first)
    assert not verify_code("WRONG", first)


def test_code_verification_handles_missing_and_malformed_hashes() -> None:
    assert not verify_code("x", None)
    assert not verify_code("x", "")
    assert not verify_code("x", "not-a-hash")
    assert not verify_code("x", "md5$1$abc$def")
    assert not verify_code("x", "pbkdf2_sha256$notint$abc$def")
    assert not verify_code("x", "pbkdf2_sha256$100$zz$def")


def test_generated_codes_use_safe_alphabet() -> None:
    code = generate_code(10)
    assert len(code) == 10
    allowed = set("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
    assert set(code) <= allowed
    assert generate_code() != generate_code()


def test_resumption_token_round_trip_expiry_and_tamper() -> None:
    now = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    token = issue_resumption_token("attempt-1", "student-1", "secret", 60, now)
    payload = verify_resumption_token(token, "secret", now + timedelta(seconds=30))
    assert payload is not None
    assert payload["attempt_id"] == "attempt-1"
    assert payload["student_id"] == "student-1"

    assert verify_resumption_token(token, "secret", now + timedelta(seconds=61)) is None
    assert verify_resumption_token(token, "wrong-secret", now) is None
    assert verify_resumption_token(token + "x", "secret", now) is None
    assert verify_resumption_token("no-dot", "secret", now) is None
    assert verify_resumption_token("bad.token", "secret", now) is None


def test_verification_token_is_bound_to_doc_id_and_secret() -> None:
    token = issue_verification_token("doc123", "secret")
    assert token.startswith("doc123.")
    assert issue_verification_token("doc123", "secret") == token
    assert issue_verification_token("doc123", "other") != token
    assert issue_verification_token("doc124", "secret") != token
