from typing import Any

from fastapi import APIRouter
from sqlalchemy import select

from app.audit import record_audit
from app.auth.dependencies import CurrentUser, DbDep, StudentUser
from app.db import utcnow
from app.errors import AppError
from app.models import AttemptStatus, Course, Dispute, Exam, ExamAttempt, Question, Role
from app.schemas import DisputeCreate, DisputeMessageRequest

router = APIRouter(prefix="/disputes", tags=["disputes"])


async def _dispute_access(db: DbDep, user: Any, dispute: Dispute) -> None:
    if user.role == Role.SYSTEM_ADMIN.value:
        raise AppError(403, "forbidden", "SystemAdmin has no dispute access")
    if user.role == Role.SUPER_ADMIN.value:
        return
    if user.role == Role.STUDENT.value:
        if dispute.student_id != user.id:
            raise AppError(403, "forbidden", "This dispute belongs to another student")
        return
    if user.role == Role.TEACHER.value:
        attempt = await db.get(ExamAttempt, dispute.attempt_id)
        exam = await db.get(Exam, attempt.exam_id) if attempt else None
        course = await db.get(Course, exam.course_id) if exam else None
        if course is None or course.teacher_id != user.id:
            raise AppError(403, "forbidden", "You do not own this exam")
        return
    raise AppError(403, "forbidden", "Insufficient permissions")


async def _load_dispute(db: DbDep, user: Any, dispute_id: str) -> Dispute:
    dispute = await db.get(Dispute, dispute_id)
    if dispute is None:
        raise AppError(404, "not_found", "Dispute not found")
    await _dispute_access(db, user, dispute)
    return dispute


@router.post("", status_code=201)
async def create_dispute(
    body: DisputeCreate,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    attempt = await db.get(ExamAttempt, body.attempt_id)
    if attempt is None:
        raise AppError(404, "not_found", "Attempt not found")
    if attempt.student_id != user.id:
        raise AppError(403, "forbidden", "This attempt belongs to another student")
    if attempt.status not in {
        AttemptStatus.SUBMITTED.value,
        AttemptStatus.FORCE_SUBMITTED.value,
    }:
        raise AppError(409, "wrong_state", "Disputes can only be opened on submitted attempts")
    if body.question_id is not None:
        question = await db.get(Question, body.question_id)
        if question is None or question.exam_id != attempt.exam_id:
            raise AppError(404, "not_found", "Question not found")
    now = utcnow()
    dispute = Dispute(
        attempt_id=attempt.id,
        question_id=body.question_id,
        student_id=user.id,
        status="open",
        thread=[
            {
                "author_id": user.id,
                "role": user.role,
                "body": body.body,
                "created_at": now.isoformat(),
            }
        ],
    )
    db.add(dispute)
    await db.commit()
    await db.refresh(dispute)
    return {
        "id": dispute.id,
        "attempt_id": dispute.attempt_id,
        "question_id": dispute.question_id,
        "student_id": dispute.student_id,
        "status": dispute.status,
        "thread": dispute.thread,
    }


@router.get("")
async def list_disputes(db: DbDep, user: CurrentUser) -> list[dict[str, Any]]:
    if user.role == Role.SYSTEM_ADMIN.value:
        raise AppError(403, "forbidden", "SystemAdmin has no dispute access")
    query = select(Dispute)
    if user.role == Role.STUDENT.value:
        query = query.where(Dispute.student_id == user.id)
    elif user.role == Role.TEACHER.value:
        query = (
            query.join(ExamAttempt, ExamAttempt.id == Dispute.attempt_id)
            .join(Exam, Exam.id == ExamAttempt.exam_id)
            .join(Course, Course.id == Exam.course_id)
            .where(Course.teacher_id == user.id)
        )
    disputes = list(await db.scalars(query))
    return [
        {
            "id": dispute.id,
            "attempt_id": dispute.attempt_id,
            "question_id": dispute.question_id,
            "student_id": dispute.student_id,
            "status": dispute.status,
            "thread": dispute.thread,
        }
        for dispute in disputes
    ]


@router.get("/{dispute_id}")
async def get_dispute(dispute_id: str, db: DbDep, user: CurrentUser) -> dict[str, Any]:
    dispute = await _load_dispute(db, user, dispute_id)
    return {
        "id": dispute.id,
        "attempt_id": dispute.attempt_id,
        "question_id": dispute.question_id,
        "student_id": dispute.student_id,
        "status": dispute.status,
        "thread": dispute.thread,
    }


@router.post("/{dispute_id}/messages")
async def add_dispute_message(
    dispute_id: str,
    body: DisputeMessageRequest,
    db: DbDep,
    user: CurrentUser,
) -> dict[str, Any]:
    dispute = await _load_dispute(db, user, dispute_id)
    if dispute.status == "resolved":
        raise AppError(409, "wrong_state", "Resolved dispute threads are locked")
    now = utcnow()
    dispute.thread = [
        *dispute.thread,
        {
            "author_id": user.id,
            "role": user.role,
            "body": body.body,
            "created_at": now.isoformat(),
        },
    ]
    await db.commit()
    await db.refresh(dispute)
    return {
        "id": dispute.id,
        "attempt_id": dispute.attempt_id,
        "question_id": dispute.question_id,
        "student_id": dispute.student_id,
        "status": dispute.status,
        "thread": dispute.thread,
    }


@router.post("/{dispute_id}/resolve")
async def resolve_dispute(
    dispute_id: str,
    db: DbDep,
    user: CurrentUser,
) -> dict[str, Any]:
    if user.role not in {Role.TEACHER.value, Role.SUPER_ADMIN.value}:
        raise AppError(403, "forbidden", "Only teachers or SuperAdmins can resolve disputes")
    dispute = await _load_dispute(db, user, dispute_id)
    if dispute.status == "resolved":
        raise AppError(409, "wrong_state", "Dispute is already resolved")
    dispute.status = "resolved"
    record_audit(
        db,
        actor_id=user.id,
        action="dispute.resolved",
        target_type="dispute",
        target_id=dispute.id,
        metadata={"dispute_id": dispute.id},
    )
    await db.commit()
    await db.refresh(dispute)
    return {
        "id": dispute.id,
        "attempt_id": dispute.attempt_id,
        "question_id": dispute.question_id,
        "student_id": dispute.student_id,
        "status": dispute.status,
        "thread": dispute.thread,
    }
