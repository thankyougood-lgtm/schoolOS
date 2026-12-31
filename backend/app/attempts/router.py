from datetime import timedelta
from typing import Any

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.audit import record_audit
from app.auth.dependencies import DbDep, SettingsDep, StudentUser
from app.db import utcnow
from app.errors import AppError
from app.exams.access import (
    attempt_effective_end,
    attempt_is_active,
    ensure_utc,
    exam_effective_end,
    exam_targets_student,
    force_submit_if_expired,
    get_own_attempt,
    platform_code_hash,
    remaining_seconds,
    to_iso,
)
from app.grading import grade_attempt
from app.models import (
    Answer,
    AnswerMutation,
    AttemptStatus,
    AwayEvent,
    Exam,
    ExamAttempt,
    ExamStatus,
    Question,
)
from app.schemas import (
    AnswerMutationRequest,
    AttemptStartRequest,
    AwayEventRequest,
    ReentryRequest,
)
from app.security.codes import verify_code
from app.security.tokens import issue_resumption_token

router = APIRouter(prefix="/attempts", tags=["attempts"])


async def _load_active_attempt(
    db: DbDep,
    user: StudentUser,
    attempt_id: str,
) -> tuple[ExamAttempt, Exam, Any]:
    attempt, exam = await get_own_attempt(db, user, attempt_id)
    now = utcnow()
    exam_over_statuses = {
        ExamStatus.ENDED.value,
        ExamStatus.REVIEW.value,
        ExamStatus.PUBLISHED.value,
        ExamStatus.ARCHIVED.value,
    }
    if attempt_is_active(attempt):
        if exam.status in exam_over_statuses or (
            exam.status != ExamStatus.LIVE.value
            and attempt.status == AttemptStatus.IN_PROGRESS.value
        ):
            attempt.status = AttemptStatus.FORCE_SUBMITTED.value
            attempt.submitted_at = now
            attempt.score = await grade_attempt(db, attempt.id)
            await db.commit()
            raise AppError(409, "exam_ended", "This exam has ended")
        if await force_submit_if_expired(db, attempt, exam, now):
            await db.commit()
            raise AppError(409, "exam_ended", "Your time for this exam has ended")
    if attempt.status == AttemptStatus.INVALIDATED.value:
        raise AppError(409, "attempt_invalidated", "Your attempt was nullified by your teacher")
    if exam.status in exam_over_statuses and attempt.status in {
        AttemptStatus.SUBMITTED.value,
        AttemptStatus.FORCE_SUBMITTED.value,
    }:
        raise AppError(409, "exam_ended", "This exam has ended")
    if attempt.status == AttemptStatus.REENTRY_REQUIRED.value:
        raise AppError(
            409,
            "reentry_required",
            "You must re-enter with a valid re-entry code to resume this attempt",
        )
    if attempt.status == AttemptStatus.FORCE_SUBMITTED.value:
        raise AppError(409, "exam_ended", "Your time for this exam has ended")
    if attempt.status != AttemptStatus.IN_PROGRESS.value:
        raise AppError(409, "wrong_state", "This attempt is not active")
    return attempt, exam, now


@router.post("/start/{exam_id}", status_code=201)
async def start_attempt(
    exam_id: str,
    body: AttemptStartRequest,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    exam = await db.get(Exam, exam_id)
    if exam is None:
        raise AppError(404, "not_found", "Exam not found")
    if exam.status in {
        ExamStatus.ENDED.value,
        ExamStatus.REVIEW.value,
        ExamStatus.PUBLISHED.value,
        ExamStatus.ARCHIVED.value,
    }:
        raise AppError(409, "exam_ended", "This exam has ended")
    if exam.status != ExamStatus.LIVE.value:
        raise AppError(409, "wrong_state", "This exam is not live")
    if not exam_targets_student(exam, user):
        raise AppError(403, "forbidden", "This exam is not assigned to your grade or section")
    now = utcnow()

    existing = await db.scalar(
        select(ExamAttempt).where(ExamAttempt.exam_id == exam.id, ExamAttempt.student_id == user.id)
    )
    if existing is not None:
        if existing.status == AttemptStatus.INVALIDATED.value:
            raise AppError(
                409, "attempt_invalidated", "Your attempt was nullified by your teacher"
            )
        if existing.status == AttemptStatus.REENTRY_REQUIRED.value:
            raise AppError(409, "reentry_required", "Re-entry is required to resume this attempt")
        if attempt_is_active(existing):
            db.add(
                AwayEvent(
                    attempt_id=existing.id,
                    type="concurrent_session",
                    started_at=now,
                )
            )
            record_audit(
                db,
                actor_id=user.id,
                action="attempt.concurrent_session",
                target_type="attempt",
                target_id=existing.id,
                metadata={"exam_id": exam.id},
                now=now,
            )
            await db.commit()
            raise AppError(409, "attempt_locked", "An active attempt session already exists")
        raise AppError(409, "wrong_state", "You have already submitted this exam")

    if not verify_code(body.exam_code, exam.exam_code_hash):
        raise AppError(400, "exam_code_invalid", "Invalid exam code")

    own_end = now + timedelta(minutes=exam.duration_minutes)
    window_end = exam_effective_end(exam)
    effective_end = min(own_end, window_end) if window_end is not None else own_end
    if effective_end <= now:
        raise AppError(409, "exam_ended", "The exam window has closed")

    attempt = ExamAttempt(
        exam_id=exam.id,
        student_id=user.id,
        started_at=now,
        status=AttemptStatus.IN_PROGRESS.value,
        re_entry_count=0,
        score=0,
    )
    db.add(attempt)
    try:
        await db.flush()
        record_audit(
            db,
            actor_id=user.id,
            action="attempt.started",
            target_type="attempt",
            target_id=attempt.id,
            metadata={"exam_id": exam.id},
            now=now,
        )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise AppError(409, "attempt_locked", "An active attempt session already exists") from None
    await db.refresh(attempt)

    remaining = int((effective_end - now).total_seconds())
    return {
        "attempt_id": attempt.id,
        "exam_id": exam.id,
        "status": attempt.status,
        "started_at": to_iso(attempt.started_at),
        "effective_end": to_iso(effective_end),
        "remaining_seconds": remaining,
        "duration_seconds": remaining,
        "clipped": effective_end < own_end,
        "server_time": to_iso(now),
    }


@router.get("/available")
async def available_exams(db: DbDep, user: StudentUser) -> list[dict[str, Any]]:
    # Students may only see live exams, never questions or codes here.
    exams = await db.scalars(
        select(Exam).where(Exam.status == ExamStatus.LIVE.value).order_by(Exam.title)
    )
    now = utcnow()
    available: list[dict[str, Any]] = []
    for exam in exams:
        if not exam_targets_student(exam, user):
            continue
        end = exam_effective_end(exam)
        if end is not None and end <= now:
            continue
        available.append(
            {
                "id": exam.id,
                "title": exam.title,
                "duration_minutes": exam.duration_minutes,
                "scheduled_end": to_iso(exam.scheduled_end),
                "effective_end": to_iso(end),
                "server_time": to_iso(now),
            }
        )
    return available


@router.get("/{attempt_id}")
async def get_attempt(
    attempt_id: str,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    attempt, exam, now = await _load_active_attempt(db, user, attempt_id)
    questions = list(
        await db.scalars(
            select(Question).where(Question.exam_id == exam.id).order_by(Question.order)
        )
    )
    answers = list(await db.scalars(select(Answer).where(Answer.attempt_id == attempt.id)))
    return {
        "attempt_id": attempt.id,
        "exam_id": exam.id,
        "exam_title": exam.title,
        "status": attempt.status,
        "started_at": to_iso(attempt.started_at),
        "server_time": to_iso(now),
        "effective_end": to_iso(attempt_effective_end(exam, attempt)),
        "remaining_seconds": remaining_seconds(exam, attempt, now),
        "questions": [
            {
                "id": question.id,
                "order": question.order,
                "prompt": question.prompt,
                "options": question.options,
                "points": question.points,
            }
            for question in questions
        ],
        "answers": [
            {
                "question_id": answer.question_id,
                "selected_option": answer.selected_option,
                "flagged": answer.flagged,
                "first_answered_at": to_iso(answer.first_answered_at),
                "last_changed_at": to_iso(answer.last_changed_at),
                "time_on_task_ms": answer.time_on_task_ms,
            }
            for answer in answers
        ],
    }


@router.put("/{attempt_id}/answers/{question_id}")
async def mutate_answer(
    attempt_id: str,
    question_id: str,
    body: AnswerMutationRequest,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    attempt, exam, now = await _load_active_attempt(db, user, attempt_id)
    question = await db.get(Question, question_id)
    if question is None or question.exam_id != exam.id:
        raise AppError(404, "not_found", "Question not found")

    existing_mutation = await db.scalar(
        select(AnswerMutation).where(
            AnswerMutation.attempt_id == attempt.id,
            AnswerMutation.mutation_id == body.mutation_id,
        )
    )
    if existing_mutation is not None:
        response = dict(existing_mutation.response)
        response["server_time"] = to_iso(now)
        response["remaining_seconds"] = remaining_seconds(exam, attempt, now)
        return response

    fields_set = body.model_fields_set
    if "selected_option" in fields_set and body.selected_option is not None:
        if body.selected_option >= len(question.options):
            raise AppError(400, "validation_error", "selected_option is out of range")

    answer = await db.scalar(
        select(Answer).where(Answer.attempt_id == attempt.id, Answer.question_id == question.id)
    )
    if answer is None:
        answer = Answer(
            attempt_id=attempt.id,
            question_id=question.id,
            selected_option=None,
            flagged=False,
            time_on_task_ms=0,
        )
        db.add(answer)

    if "selected_option" in fields_set:
        if answer.first_answered_at is None and body.selected_option is not None:
            answer.first_answered_at = now
        if answer.last_changed_at is not None:
            delta_ms = int((now - ensure_utc(answer.last_changed_at)).total_seconds() * 1000)
            if delta_ms > 0:
                answer.time_on_task_ms += delta_ms
        answer.selected_option = body.selected_option

    if body.flagged is not None:
        answer.flagged = body.flagged
    answer.last_changed_at = now

    snapshot = {
        "attempt_id": attempt.id,
        "question_id": question.id,
        "selected_option": answer.selected_option,
        "flagged": answer.flagged,
        "first_answered_at": to_iso(answer.first_answered_at),
        "last_changed_at": to_iso(answer.last_changed_at),
        "time_on_task_ms": answer.time_on_task_ms,
        "server_time": to_iso(now),
        "remaining_seconds": remaining_seconds(exam, attempt, now),
    }
    db.add(
        AnswerMutation(
            attempt_id=attempt.id,
            mutation_id=body.mutation_id,
            response=snapshot,
            created_at=now,
        )
    )
    await db.commit()
    return snapshot


@router.post("/{attempt_id}/submit")
async def submit_attempt(
    attempt_id: str,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    attempt, _exam, now = await _load_active_attempt(db, user, attempt_id)
    attempt.status = AttemptStatus.SUBMITTED.value
    attempt.submitted_at = now
    attempt.score = await grade_attempt(db, attempt.id)
    await db.commit()
    # Students cannot see scores before results are published.
    return {
        "attempt_id": attempt.id,
        "status": attempt.status,
        "submitted_at": to_iso(now),
        "server_time": to_iso(now),
    }


@router.post("/{attempt_id}/away")
async def record_away_event(
    attempt_id: str,
    body: AwayEventRequest,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    attempt, exam = await get_own_attempt(db, user, attempt_id)
    now = utcnow()
    if attempt.status == AttemptStatus.INVALIDATED.value:
        raise AppError(409, "attempt_invalidated", "Your attempt was nullified by your teacher")
    if attempt_is_active(attempt) and await force_submit_if_expired(db, attempt, exam, now):
        await db.commit()
        raise AppError(409, "exam_ended", "Your time for this exam has ended")
    if attempt.status not in {
        AttemptStatus.IN_PROGRESS.value,
        AttemptStatus.REENTRY_REQUIRED.value,
    }:
        raise AppError(409, "wrong_state", "This attempt is not active")

    db.add(AwayEvent(attempt_id=attempt.id, type=body.type, started_at=now))
    if attempt.status == AttemptStatus.IN_PROGRESS.value:
        attempt.status = AttemptStatus.REENTRY_REQUIRED.value
        attempt.lapsed_at = now
    record_audit(
        db,
        actor_id=user.id,
        action="attempt.away",
        target_type="attempt",
        target_id=attempt.id,
        metadata={"type": body.type},
        now=now,
    )
    await db.commit()
    return {
        "attempt_id": attempt.id,
        "status": attempt.status,
        "lapsed_at": to_iso(attempt.lapsed_at),
        "server_time": to_iso(now),
    }


@router.post("/{attempt_id}/reentry")
async def reentry_attempt(
    attempt_id: str,
    body: ReentryRequest,
    db: DbDep,
    user: StudentUser,
    settings: SettingsDep,
) -> dict[str, Any]:
    attempt, exam = await get_own_attempt(db, user, attempt_id)
    now = utcnow()

    # Nullified is final: report it even after the exam has ended.
    if attempt.status == AttemptStatus.INVALIDATED.value:
        raise AppError(409, "attempt_invalidated", "Your attempt was nullified by your teacher")
    if exam.status in {
        ExamStatus.ENDED.value,
        ExamStatus.REVIEW.value,
        ExamStatus.PUBLISHED.value,
        ExamStatus.ARCHIVED.value,
    }:
        raise AppError(409, "exam_ended", "Exam over")
    if exam.status != ExamStatus.LIVE.value:
        raise AppError(409, "wrong_state", "This exam is not live")
    if attempt.status in {
        AttemptStatus.SUBMITTED.value,
        AttemptStatus.FORCE_SUBMITTED.value,
    }:
        raise AppError(409, "wrong_state", "This attempt is already submitted")
    if attempt.status != AttemptStatus.REENTRY_REQUIRED.value:
        raise AppError(409, "wrong_state", "This attempt does not require re-entry")

    # The window can close while the student is away; settle the attempt before
    # checking a rate-limit lock so the student is not stuck in re-entry limbo.
    if await force_submit_if_expired(db, attempt, exam, now):
        await db.commit()
        raise AppError(409, "exam_ended", "Your time for this exam has ended")

    if attempt.reentry_locked_until is not None and now < ensure_utc(attempt.reentry_locked_until):
        raise AppError(429, "reentry_rate_limited", "Too many failed re-entry attempts")

    platform_hash = await platform_code_hash(db)
    valid = (
        verify_code(body.code, exam.reentry_code_hash)
        and not verify_code(body.code, exam.exam_code_hash)
        and not verify_code(body.code, platform_hash)
    )
    if not valid:
        attempt.reentry_failed_attempts += 1
        locked = attempt.reentry_failed_attempts >= settings.reentry_max_failures
        if locked:
            attempt.reentry_locked_until = now + timedelta(minutes=settings.reentry_lock_minutes)
        record_audit(
            db,
            actor_id=user.id,
            action="reentry.failed",
            target_type="attempt",
            target_id=attempt.id,
            metadata={
                "attempt_id": attempt.id,
                "failed_attempts": attempt.reentry_failed_attempts,
                "locked": locked,
            },
            now=now,
        )
        await db.commit()
        if locked:
            raise AppError(429, "reentry_rate_limited", "Too many failed re-entry attempts")
        raise AppError(400, "reentry_code_invalid", "Invalid re-entry code")

    pause_start = ensure_utc(attempt.lapsed_at) if attempt.lapsed_at else now
    attempt.paused_seconds += max(0, int((now - pause_start).total_seconds()))
    attempt.reentry_failed_attempts = 0
    attempt.reentry_locked_until = None
    attempt.re_entry_count += 1
    attempt.lapsed_at = None
    attempt.status = AttemptStatus.IN_PROGRESS.value
    latest_away = await db.scalar(
        select(AwayEvent)
        .where(AwayEvent.attempt_id == attempt.id, AwayEvent.resumed_at.is_(None))
        .order_by(AwayEvent.started_at.desc())
    )
    if latest_away is not None:
        latest_away.resumed_at = now
        if latest_away.ended_at is None:
            latest_away.ended_at = now
    record_audit(
        db,
        actor_id=user.id,
        action="reentry.success",
        target_type="attempt",
        target_id=attempt.id,
        metadata={"attempt_id": attempt.id, "re_entry_count": attempt.re_entry_count},
        now=now,
    )
    token = issue_resumption_token(
        attempt.id,
        user.id,
        settings.app_secret,
        settings.resumption_token_ttl_seconds,
        now,
    )
    await db.commit()
    return {
        "attempt_id": attempt.id,
        "resumption_token": token,
        "server_time": to_iso(now),
        "remaining_seconds": remaining_seconds(exam, attempt, now),
        "effective_end": to_iso(attempt_effective_end(exam, attempt)),
    }
