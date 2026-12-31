from typing import Any

from fastapi import APIRouter
from sqlalchemy import select

from app.auth.dependencies import DbDep, StudentUser
from app.exams.access import to_iso
from app.models import AttemptStatus, Exam, ExamAttempt, ExamStatus

router = APIRouter(prefix="/results", tags=["results"])


@router.get("")
async def my_results(db: DbDep, user: StudentUser) -> dict[str, Any]:
    rows = await db.execute(
        select(ExamAttempt, Exam)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(
            ExamAttempt.student_id == user.id,
            ExamAttempt.status != AttemptStatus.INVALIDATED.value,
            Exam.status.in_([ExamStatus.PUBLISHED.value, ExamStatus.ARCHIVED.value]),
        )
        .order_by(Exam.published_at.desc())
    )
    return {
        "results": [
            {
                "exam_id": exam.id,
                "exam_title": exam.title,
                "attempt_id": attempt.id,
                "score": attempt.score,
                "status": attempt.status,
                "submitted_at": to_iso(attempt.submitted_at),
                "published_at": to_iso(exam.published_at),
            }
            for attempt, exam in rows.all()
        ]
    }
