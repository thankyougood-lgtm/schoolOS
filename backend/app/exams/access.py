from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import AppError
from app.models import (
    AttemptStatus,
    Course,
    Exam,
    ExamAttempt,
    ExamStatus,
    PlatformState,
    Question,
    Role,
    User,
)

EXAM_OVER_STATUSES = {
    ExamStatus.ENDED.value,
    ExamStatus.REVIEW.value,
    ExamStatus.PUBLISHED.value,
    ExamStatus.ARCHIVED.value,
}


def ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def to_iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    return ensure_utc(value).isoformat()


def exam_effective_end(exam: Exam) -> datetime | None:
    if exam.scheduled_end is None:
        return None
    return ensure_utc(exam.scheduled_end) + timedelta(seconds=exam.time_extension_seconds)


def attempt_effective_end(exam: Exam, attempt: ExamAttempt) -> datetime:
    own_end = ensure_utc(attempt.started_at) + timedelta(
        minutes=exam.duration_minutes, seconds=attempt.paused_seconds or 0
    )
    exam_end = exam_effective_end(exam)
    if exam_end is None:
        return own_end
    return min(own_end, exam_end)


def _timer_now(attempt: ExamAttempt, now: datetime) -> datetime:
    # While a student is out of the exam, the personal timer is frozen.
    if (
        attempt.status == AttemptStatus.REENTRY_REQUIRED.value
        and attempt.lapsed_at is not None
    ):
        return ensure_utc(attempt.lapsed_at)
    return now


def remaining_seconds(exam: Exam, attempt: ExamAttempt, now: datetime) -> int:
    exam_end = exam_effective_end(exam)
    if exam_end is not None and now >= exam_end:
        return 0
    end = attempt_effective_end(exam, attempt)
    delta = (end - _timer_now(attempt, now)).total_seconds()
    return max(0, int(delta))


def is_attempt_expired(exam: Exam, attempt: ExamAttempt, now: datetime) -> bool:
    # The exam window still closes on wall-clock time; the pause only extends
    # the student's own time inside that window.
    exam_end = exam_effective_end(exam)
    if exam_end is not None and now >= exam_end:
        return True
    return _timer_now(attempt, now) >= attempt_effective_end(exam, attempt)


def exam_targets_student(exam: Exam, student: User) -> bool:
    # Empty lists are legacy exams without restrictions.
    if exam.target_grades and student.grade not in exam.target_grades:
        return False
    if exam.target_sections and student.section not in exam.target_sections:
        return False
    return True


async def get_exam_for_actor(db: AsyncSession, actor: User, exam_id: str) -> Exam:
    if actor.role == Role.SYSTEM_ADMIN.value:
        raise AppError(403, "forbidden", "SystemAdmin has no exam-content access")
    exam = await db.get(Exam, exam_id)
    if exam is None:
        raise AppError(404, "not_found", "Exam not found")
    if actor.role == Role.SUPER_ADMIN.value:
        return exam
    if actor.role != Role.TEACHER.value:
        raise AppError(403, "forbidden", "Insufficient permissions")
    course = await db.get(Course, exam.course_id)
    if course is None or course.teacher_id != actor.id:
        raise AppError(403, "forbidden", "You do not own this exam")
    return exam


async def get_course_for_actor(db: AsyncSession, actor: User, course_id: str) -> Course:
    if actor.role == Role.SYSTEM_ADMIN.value:
        raise AppError(403, "forbidden", "SystemAdmin has no course access")
    if actor.role not in {Role.TEACHER.value, Role.SUPER_ADMIN.value}:
        raise AppError(403, "forbidden", "Insufficient permissions")
    course = await db.get(Course, course_id)
    if course is None:
        raise AppError(404, "not_found", "Course not found")
    if actor.role == Role.TEACHER.value and course.teacher_id != actor.id:
        raise AppError(403, "forbidden", "You do not own this course")
    return course


async def get_question(db: AsyncSession, exam: Exam, question_id: str) -> Question:
    question = await db.get(Question, question_id)
    if question is None or question.exam_id != exam.id:
        raise AppError(404, "not_found", "Question not found")
    return question


async def get_own_attempt(
    db: AsyncSession,
    student: User,
    attempt_id: str,
    *,
    allow_system_admin: bool = False,
) -> tuple[ExamAttempt, Exam]:
    if student.role == Role.SYSTEM_ADMIN.value and not allow_system_admin:
        raise AppError(403, "forbidden", "Insufficient permissions")
    attempt = await db.get(ExamAttempt, attempt_id)
    if attempt is None:
        raise AppError(404, "not_found", "Attempt not found")
    if attempt.student_id != student.id:
        raise AppError(403, "forbidden", "This attempt belongs to another student")
    exam = await db.get(Exam, attempt.exam_id)
    if exam is None:
        raise AppError(404, "not_found", "Exam not found")
    return attempt, exam


def attempt_is_active(attempt: ExamAttempt) -> bool:
    return attempt.status in {AttemptStatus.IN_PROGRESS.value, AttemptStatus.REENTRY_REQUIRED.value}


async def platform_code_hash(db: AsyncSession) -> str | None:
    state = await db.get(PlatformState, "platform")
    return state.code_hash if state else None


async def force_submit_if_expired(
    db: AsyncSession,
    attempt: ExamAttempt,
    exam: Exam,
    now: datetime,
) -> bool:
    if not attempt_is_active(attempt):
        return False
    if exam.status != ExamStatus.LIVE.value or is_attempt_expired(exam, attempt, now):
        attempt.status = AttemptStatus.FORCE_SUBMITTED.value
        attempt.submitted_at = now
        from app.grading import grade_attempt

        attempt.score = await grade_attempt(db, attempt.id)
        return True
    return False
