from typing import Any

from fastapi import APIRouter
from sqlalchemy import select

from app.auth.dependencies import DbDep, SettingsDep, StudentUser
from app.db import utcnow
from app.errors import AppError
from app.exams.access import to_iso
from app.models import User, VerificationDoc
from app.security.tokens import generate_verification_doc_id, issue_verification_token

router = APIRouter(tags=["verification"])


@router.post("/verification-docs", status_code=201)
async def issue_verification_doc(
    db: DbDep,
    user: StudentUser,
    settings: SettingsDep,
) -> dict[str, Any]:
    doc_id = generate_verification_doc_id()
    token = issue_verification_token(doc_id, settings.app_secret)
    now = utcnow()
    doc = VerificationDoc(id=doc_id, student_id=user.id, token=token, issued_at=now)
    db.add(doc)
    await db.commit()
    base = settings.verification_base_url.rstrip("/")
    return {
        "token": token,
        "url": f"{base}/verification/{token}",
        "issued_at": to_iso(now),
    }


@router.get("/verification/{token}")
async def view_verification_doc(token: str, db: DbDep) -> dict[str, Any]:
    doc = await db.scalar(select(VerificationDoc).where(VerificationDoc.token == token))
    if doc is None:
        raise AppError(404, "not_found", "Verification document not found")
    student = await db.get(User, doc.student_id)
    if student is None:
        raise AppError(404, "not_found", "Student not found")
    return {
        "student_email": student.email,
        "issued_at": to_iso(doc.issued_at),
    }
