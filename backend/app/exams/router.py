from datetime import datetime
from typing import Any

from fastapi import APIRouter, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import record_audit
from app.auth.dependencies import DbDep, SettingsDep, SuperAdminUser, TeacherOrSuperUser
from app.db import utcnow
from app.errors import AppError
from app.exams.access import (
    attempt_is_active,
    ensure_utc,
    exam_effective_end,
    get_exam_for_actor,
    get_question,
    remaining_seconds,
    to_iso,
)
from app.exams.state_machine import transition_exam
from app.grading import grade_attempt, grade_exam_questions
from app.models import (
    Answer,
    AttemptStatus,
    AwayEvent,
    Course,
    Exam,
    ExamAttempt,
    ExamStatus,
    Question,
    Role,
    User,
)
from app.schemas import (
    ExamCreate,
    ExamResponse,
    ExamScheduleRequest,
    ExamUpdate,
    ExtensionRequest,
    QuestionCreate,
    QuestionResponse,
    QuestionUpdate,
    ReentryCodeRequest,
)
from app.security.codes import generate_code, hash_code, verify_code
from app.security.crypto import decrypt_code, encrypt_code
from app.xlsx import build_xlsx

router = APIRouter(prefix="/exams", tags=["exams"])

EDITABLE_QUESTION_STATUSES = {
    ExamStatus.DRAFT.value,
    ExamStatus.REVIEW.value,
    ExamStatus.PUBLISHED.value,
}


async def _transition(
    db: AsyncSession,
    exam: Exam,
    target: ExamStatus,
    actor: User,
    *,
    now: datetime | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    moment = now or utcnow()
    transition_exam(exam, target, actor_role=Role(actor.role), now=moment)
    record_audit(
        db,
        actor_id=actor.id,
        action=f"exam.{target.value}",
        target_type="exam",
        target_id=exam.id,
        metadata={"exam_id": exam.id, **(metadata or {})},
        now=moment,
    )


@router.post("", response_model=ExamResponse, status_code=201)
async def create_exam(body: ExamCreate, db: DbDep, user: TeacherOrSuperUser) -> Exam:
    course = await db.get(Course, body.course_id)
    if course is None:
        raise AppError(404, "not_found", "Course not found")
    if user.role == Role.TEACHER.value and course.teacher_id != user.id:
        raise AppError(403, "forbidden", "You do not own this course")
    exam = Exam(
        course_id=course.id,
        title=body.title,
        duration_minutes=body.duration_minutes,
        status=ExamStatus.DRAFT.value,
        time_extension_seconds=0,
        target_grades=body.target_grades,
        target_sections=body.target_sections,
    )
    db.add(exam)
    await db.flush()
    if user.role == Role.SUPER_ADMIN.value:
        record_audit(
            db,
            actor_id=user.id,
            action="exam.created",
            target_type="exam",
            target_id=exam.id,
            metadata={"exam_id": exam.id},
        )
    await db.commit()
    await db.refresh(exam)
    return exam


@router.get("", response_model=list[ExamResponse])
async def list_exams(db: DbDep, user: TeacherOrSuperUser) -> list[Exam]:
    query = select(Exam).order_by(Exam.title)
    if user.role == Role.TEACHER.value:
        query = query.join(Course, Course.id == Exam.course_id).where(Course.teacher_id == user.id)
    return list(await db.scalars(query))


@router.get("/{exam_id}", response_model=ExamResponse)
async def get_exam(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> Exam:
    return await get_exam_for_actor(db, user, exam_id)


@router.patch("/{exam_id}", response_model=ExamResponse)
async def update_exam(
    exam_id: str,
    body: ExamUpdate,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status != ExamStatus.DRAFT.value:
        raise AppError(409, "wrong_state", "Exam can only be edited in draft")
    if body.title is not None:
        exam.title = body.title
    if body.duration_minutes is not None:
        exam.duration_minutes = body.duration_minutes
    if body.target_grades is not None:
        exam.target_grades = body.target_grades
    if body.target_sections is not None:
        exam.target_sections = body.target_sections
    if user.role == Role.SUPER_ADMIN.value:
        record_audit(
            db,
            actor_id=user.id,
            action="exam.updated",
            target_type="exam",
            target_id=exam.id,
            metadata={"exam_id": exam.id},
        )
    await db.commit()
    await db.refresh(exam)
    return exam


@router.delete("/{exam_id}", status_code=204)
async def delete_exam(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> Response:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status != ExamStatus.DRAFT.value:
        raise AppError(409, "wrong_state", "Only a draft exam can be deleted")
    questions = list(await db.scalars(select(Question).where(Question.exam_id == exam.id)))
    for question in questions:
        await db.delete(question)
    if user.role == Role.SUPER_ADMIN.value:
        record_audit(
            db,
            actor_id=user.id,
            action="exam.deleted",
            target_type="exam",
            target_id=exam.id,
            metadata={"exam_id": exam.id},
        )
    await db.delete(exam)
    await db.commit()
    return Response(status_code=204)


@router.post("/{exam_id}/schedule", response_model=ExamResponse)
async def schedule_exam(
    exam_id: str,
    body: ExamScheduleRequest,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status != ExamStatus.DRAFT.value:
        raise AppError(409, "wrong_state", "Only a draft exam can be scheduled")
    if ensure_utc(body.scheduled_end) <= ensure_utc(body.scheduled_start):
        raise AppError(400, "validation_error", "scheduled_end must be after scheduled_start")
    exam.scheduled_start = ensure_utc(body.scheduled_start)
    exam.scheduled_end = ensure_utc(body.scheduled_end)
    await _transition(db, exam, ExamStatus.SCHEDULED, user)
    await db.commit()
    await db.refresh(exam)
    return exam


@router.post("/{exam_id}/arm", response_model=ExamResponse)
async def arm_exam(exam_id: str, db: DbDep, user: SuperAdminUser) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    await _transition(db, exam, ExamStatus.ARMED, user)
    await db.commit()
    await db.refresh(exam)
    return exam


@router.post("/{exam_id}/start", response_model=ExamResponse)
async def start_exam(exam_id: str, db: DbDep, user: SuperAdminUser) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    await _transition(db, exam, ExamStatus.LIVE, user)
    await db.commit()
    await db.refresh(exam)
    return exam


@router.post("/{exam_id}/end", response_model=ExamResponse)
async def end_exam(exam_id: str, db: DbDep, user: SuperAdminUser) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    now = utcnow()
    await _transition(db, exam, ExamStatus.ENDED, user, now=now)
    attempts = await db.scalars(select(ExamAttempt).where(ExamAttempt.exam_id == exam.id))
    forced = 0
    for attempt in attempts:
        if attempt_is_active(attempt):
            attempt.status = "force_submitted"
            attempt.submitted_at = now
            attempt.score = await grade_attempt(db, attempt.id)
            forced += 1
    record_audit(
        db,
        actor_id=user.id,
        action="exam.force_submitted_attempts",
        target_type="exam",
        target_id=exam.id,
        metadata={"exam_id": exam.id, "attempts": forced},
        now=now,
    )
    await db.commit()
    await db.refresh(exam)
    return exam


@router.post("/{exam_id}/review", response_model=ExamResponse)
async def review_exam(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    await _transition(db, exam, ExamStatus.REVIEW, user)
    await db.commit()
    await db.refresh(exam)
    return exam


@router.post("/{exam_id}/publish", response_model=ExamResponse)
async def publish_exam(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    await _transition(db, exam, ExamStatus.PUBLISHED, user)
    await db.commit()
    await db.refresh(exam)
    return exam


@router.post("/{exam_id}/archive", response_model=ExamResponse)
async def archive_exam(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> Exam:
    exam = await get_exam_for_actor(db, user, exam_id)
    await _transition(db, exam, ExamStatus.ARCHIVED, user)
    await db.commit()
    await db.refresh(exam)
    return exam


@router.post("/{exam_id}/extend")
async def extend_exam(
    exam_id: str,
    body: ExtensionRequest,
    db: DbDep,
    user: SuperAdminUser,
) -> dict[str, Any]:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status != ExamStatus.LIVE.value:
        raise AppError(409, "wrong_state", "Time extensions apply only to a live exam")
    exam.time_extension_seconds += body.seconds
    now = utcnow()
    record_audit(
        db,
        actor_id=user.id,
        action="exam.extended",
        target_type="exam",
        target_id=exam.id,
        metadata={
            "exam_id": exam.id,
            "seconds_added": body.seconds,
            "reason": body.reason,
        },
        now=now,
    )
    await db.commit()
    effective_end = exam_effective_end(exam)
    return {
        "exam_id": exam.id,
        "time_extension_seconds": exam.time_extension_seconds,
        "effective_end": to_iso(effective_end),
        "server_time": to_iso(now),
    }


@router.post("/{exam_id}/exam-code")
async def issue_exam_code(
    exam_id: str,
    db: DbDep,
    user: SuperAdminUser,
    settings: SettingsDep,
) -> dict[str, bool]:
    exam = await get_exam_for_actor(db, user, exam_id)
    code = generate_code()
    while exam.reentry_code_hash and verify_code(code, exam.reentry_code_hash):
        code = generate_code()
    exam.exam_code_hash = hash_code(code)
    exam.exam_code_encrypted = encrypt_code(code, settings.app_secret)
    record_audit(
        db,
        actor_id=user.id,
        action="exam_code.issued",
        target_type="exam",
        target_id=exam.id,
        metadata={"exam_id": exam.id},
    )
    await db.commit()
    # Issue and rotate responses never carry the code; reveal is a separate
    # audited, role-guarded read so plaintext leaves the server only on request.
    return {"issued": True}


@router.get("/{exam_id}/exam-code")
async def view_exam_code(
    exam_id: str,
    db: DbDep,
    user: SuperAdminUser,
    settings: SettingsDep,
) -> dict[str, str]:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.exam_code_hash is None:
        raise AppError(404, "not_found", "Exam code has not been issued")
    code = decrypt_code(exam.exam_code_encrypted, settings.app_secret)
    if code is None:
        raise AppError(409, "code_unavailable", "Exam code cannot be revealed with this key")
    record_audit(
        db,
        actor_id=user.id,
        action="exam_code.viewed",
        target_type="exam",
        target_id=exam.id,
        metadata={"exam_id": exam.id},
    )
    await db.commit()
    return {"exam_code": code}


@router.post("/{exam_id}/reentry-code")
async def set_reentry_code(
    exam_id: str,
    db: DbDep,
    user: TeacherOrSuperUser,
    settings: SettingsDep,
    body: ReentryCodeRequest | None = None,
) -> dict[str, bool]:
    exam = await get_exam_for_actor(db, user, exam_id)
    code = body.code if body and body.code else generate_code()
    if exam.exam_code_hash and verify_code(code, exam.exam_code_hash):
        raise AppError(400, "validation_error", "Re-entry code must differ from the exam code")
    exam.reentry_code_hash = hash_code(code)
    exam.reentry_code_encrypted = encrypt_code(code, settings.app_secret)
    record_audit(
        db,
        actor_id=user.id,
        action="reentry_code.rotated",
        target_type="exam",
        target_id=exam.id,
        metadata={"exam_id": exam.id},
    )
    await db.commit()
    return {"rotated": True}


@router.get("/{exam_id}/reentry-code")
async def view_reentry_code(
    exam_id: str,
    db: DbDep,
    user: TeacherOrSuperUser,
    settings: SettingsDep,
) -> dict[str, str]:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.reentry_code_hash is None:
        raise AppError(404, "not_found", "Re-entry code has not been set")
    code = decrypt_code(exam.reentry_code_encrypted, settings.app_secret)
    if code is None:
        raise AppError(409, "code_unavailable", "Re-entry code cannot be revealed with this key")
    record_audit(
        db,
        actor_id=user.id,
        action="reentry_code.viewed",
        target_type="exam",
        target_id=exam.id,
        metadata={"exam_id": exam.id},
    )
    await db.commit()
    return {"reentry_code": code}


@router.post("/{exam_id}/questions", response_model=QuestionResponse, status_code=201)
async def create_question(
    exam_id: str,
    body: QuestionCreate,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> Question:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status != ExamStatus.DRAFT.value:
        raise AppError(409, "wrong_state", "Questions can only be added in draft")
    question = Question(
        exam_id=exam.id,
        order=body.order,
        prompt=body.prompt,
        options=body.options,
        correct_option=body.correct_option,
        points=body.points,
    )
    db.add(question)
    await db.flush()
    if user.role == Role.SUPER_ADMIN.value:
        record_audit(
            db,
            actor_id=user.id,
            action="question.created",
            target_type="exam",
            target_id=exam.id,
            metadata={"question_id": question.id},
        )
    await db.commit()
    await db.refresh(question)
    return question


@router.get("/{exam_id}/questions", response_model=list[QuestionResponse])
async def list_questions(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> list[Question]:
    exam = await get_exam_for_actor(db, user, exam_id)
    return list(
        await db.scalars(
            select(Question).where(Question.exam_id == exam.id).order_by(Question.order)
        )
    )


@router.patch("/{exam_id}/questions/{question_id}")
async def update_question(
    exam_id: str,
    question_id: str,
    body: QuestionUpdate,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> dict[str, Any]:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status not in EDITABLE_QUESTION_STATUSES:
        raise AppError(
            409, "wrong_state", "Questions can only be edited in draft, review, or published"
        )
    question = await get_question(db, exam, question_id)
    old_correct = question.correct_option

    new_options = body.options if body.options is not None else question.options
    new_correct = (
        body.correct_option if body.correct_option is not None else question.correct_option
    )
    if new_correct >= len(new_options):
        raise AppError(400, "validation_error", "correct_option is out of range")
    if any(not option for option in new_options):
        raise AppError(400, "validation_error", "options cannot be empty")

    changed = any(
        value is not None
        for value in (body.order, body.prompt, body.options, body.correct_option, body.points)
    )
    if body.order is not None:
        question.order = body.order
    if body.prompt is not None:
        question.prompt = body.prompt
    if body.options is not None:
        question.options = new_options
    if body.correct_option is not None:
        question.correct_option = new_correct
    if body.points is not None:
        question.points = body.points

    regraded_count = 0
    if exam.status in {ExamStatus.REVIEW.value, ExamStatus.PUBLISHED.value} and changed:
        affected_answer_rows = await db.scalars(
            select(Answer).where(Answer.question_id == question.id)
        )
        affected_attempt_ids = {answer.attempt_id for answer in affected_answer_rows}
        await grade_exam_questions(db, exam.id)
        if affected_attempt_ids:
            attempts = await db.scalars(
                select(ExamAttempt).where(ExamAttempt.id.in_(affected_attempt_ids))
            )
            for attempt in attempts:
                attempt.regraded = True
        regraded_count = len(affected_attempt_ids)
        record_audit(
            db,
            actor_id=user.id,
            action="question.corrected",
            target_type="exam",
            target_id=exam.id,
            metadata={
                "exam_id": exam.id,
                "question_id": question.id,
                "old_key": old_correct,
                "new_key": question.correct_option,
                "regraded_attempts": regraded_count,
            },
        )

    await db.commit()
    await db.refresh(question)
    payload = QuestionResponse.model_validate(question).model_dump(mode="json")
    payload["regraded_attempts"] = regraded_count
    return payload


@router.delete("/{exam_id}/questions/{question_id}", status_code=204)
async def delete_question(
    exam_id: str,
    question_id: str,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> Response:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status != ExamStatus.DRAFT.value:
        raise AppError(409, "wrong_state", "Questions can only be deleted in draft")
    question = await get_question(db, exam, question_id)
    if user.role == Role.SUPER_ADMIN.value:
        record_audit(
            db,
            actor_id=user.id,
            action="question.deleted",
            target_type="exam",
            target_id=exam.id,
            metadata={"question_id": question.id},
        )
    await db.delete(question)
    await db.commit()
    return Response(status_code=204)


async def _build_results(db: AsyncSession, exam: Exam) -> dict[str, Any]:
    rows = await db.execute(
        select(ExamAttempt, User)
        .join(User, User.id == ExamAttempt.student_id)
        .where(ExamAttempt.exam_id == exam.id)
        .order_by(User.email)
    )
    attempt_pairs = list(rows.all())
    questions = list(
        await db.scalars(
            select(Question).where(Question.exam_id == exam.id).order_by(Question.order)
        )
    )
    answers = (
        list(
            await db.scalars(
                select(Answer).where(
                    Answer.attempt_id.in_([attempt.id for attempt, _ in attempt_pairs])
                )
            )
        )
        if attempt_pairs
        else []
    )
    answers_by_attempt: dict[str, list[Answer]] = {}
    for answer in answers:
        answers_by_attempt.setdefault(answer.attempt_id, []).append(answer)
    away_counts: dict[str, int] = {}
    for away in (
        await db.scalars(
            select(AwayEvent).where(
                AwayEvent.attempt_id.in_([attempt.id for attempt, _ in attempt_pairs])
            )
        )
        if attempt_pairs
        else []
    ):
        away_counts[away.attempt_id] = away_counts.get(away.attempt_id, 0) + 1

    attempts_payload = []
    for attempt, student in attempt_pairs:
        attempt_answers = answers_by_attempt.get(attempt.id, [])
        attempts_payload.append(
            {
                "attempt_id": attempt.id,
                "student_id": student.id,
                "student_email": student.email,
                "student_grade": student.grade,
                "student_section": student.section,
                "score": attempt.score,
                "status": attempt.status,
                "submitted_at": to_iso(attempt.submitted_at),
                "re_entry_count": attempt.re_entry_count,
                "regraded": attempt.regraded,
                "total_time_on_task_ms": sum(answer.time_on_task_ms for answer in attempt_answers),
                "flagged_questions": sum(1 for answer in attempt_answers if answer.flagged),
                "away_events": away_counts.get(attempt.id, 0),
            }
        )

    question_stats = []
    for question in questions:
        related = [answer for answer in answers if answer.question_id == question.id]
        answered = [answer for answer in related if answer.selected_option is not None]
        correct = [a for a in answered if a.selected_option == question.correct_option]
        avg_time = (
            int(sum(answer.time_on_task_ms for answer in answered) / len(answered))
            if answered
            else 0
        )
        question_stats.append(
            {
                "question_id": question.id,
                "order": question.order,
                "prompt": question.prompt,
                "correct_option": question.correct_option,
                "points": question.points,
                "answered_count": len(answered),
                "correct_count": len(correct),
                "avg_time_on_task_ms": avg_time,
            }
        )

    return {
        "exam_id": exam.id,
        "title": exam.title,
        "status": exam.status,
        "attempts": attempts_payload,
        "question_stats": question_stats,
    }


@router.get("/{exam_id}/live-monitor")
async def live_exam_monitor(
    exam_id: str, db: DbDep, user: TeacherOrSuperUser
) -> dict[str, Any]:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status != ExamStatus.LIVE.value:
        raise AppError(409, "wrong_state", "Live monitoring is only available for a live exam")
    now = utcnow()
    rows = await db.execute(
        select(ExamAttempt, User)
        .join(User, User.id == ExamAttempt.student_id)
        .where(ExamAttempt.exam_id == exam.id)
        .order_by(User.email)
    )
    pairs = list(rows.all())
    attempt_ids = [attempt.id for attempt, _ in pairs]
    events_by_attempt: dict[str, list[AwayEvent]] = {}
    if attempt_ids:
        events = await db.scalars(
            select(AwayEvent)
            .where(AwayEvent.attempt_id.in_(attempt_ids))
            .order_by(AwayEvent.started_at)
        )
        for event in events:
            events_by_attempt.setdefault(event.attempt_id, []).append(event)

    students = []
    for attempt, student in pairs:
        attempt_events = events_by_attempt.get(attempt.id, [])
        students.append(
            {
                "attempt_id": attempt.id,
                "student_id": student.id,
                "student_name": student.full_name,
                "student_email": student.email,
                "grade": student.grade,
                "section": student.section,
                "status": attempt.status,
                "score": attempt.score,
                "started_at": to_iso(attempt.started_at),
                "submitted_at": to_iso(attempt.submitted_at),
                "lapsed_at": to_iso(attempt.lapsed_at),
                "remaining_seconds": remaining_seconds(exam, attempt, now),
                "re_entry_count": attempt.re_entry_count,
                "away_events": [
                    {
                        "type": event.type,
                        "started_at": to_iso(event.started_at),
                        "resumed_at": to_iso(event.resumed_at),
                    }
                    for event in attempt_events
                ],
            }
        )
    return {
        "exam_id": exam.id,
        "title": exam.title,
        "status": exam.status,
        "server_time": to_iso(now),
        "students": students,
    }


@router.post("/{exam_id}/attempts/{attempt_id}/invalidate")
async def invalidate_attempt(
    exam_id: str, attempt_id: str, db: DbDep, user: TeacherOrSuperUser
) -> dict[str, Any]:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status not in {
        ExamStatus.LIVE.value,
        ExamStatus.ENDED.value,
        ExamStatus.REVIEW.value,
        ExamStatus.PUBLISHED.value,
        ExamStatus.ARCHIVED.value,
    }:
        raise AppError(
            409, "wrong_state", "Attempts can only be nullified during or after a live exam"
        )
    attempt = await db.get(ExamAttempt, attempt_id)
    if attempt is None or attempt.exam_id != exam.id:
        raise AppError(404, "not_found", "Attempt not found")
    now = utcnow()
    if attempt.status != AttemptStatus.INVALIDATED.value:
        attempt.status = AttemptStatus.INVALIDATED.value
        attempt.score = 0
        if attempt.submitted_at is None:
            attempt.submitted_at = now
        record_audit(
            db,
            actor_id=user.id,
            action="attempt.invalidated",
            target_type="attempt",
            target_id=attempt.id,
            metadata={
                "exam_id": exam.id,
                "student_id": attempt.student_id,
            },
            now=now,
        )
        await db.commit()
        await db.refresh(attempt)
    return {
        "attempt_id": attempt.id,
        "exam_id": exam.id,
        "status": attempt.status,
        "score": attempt.score,
        "server_time": to_iso(now),
    }


@router.get("/{exam_id}/results")
async def get_exam_results(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> dict[str, Any]:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status not in {
        ExamStatus.ENDED.value,
        ExamStatus.REVIEW.value,
        ExamStatus.PUBLISHED.value,
        ExamStatus.ARCHIVED.value,
    }:
        raise AppError(409, "wrong_state", "Results are not available in this state")
    return await _build_results(db, exam)


@router.get("/{exam_id}/export.xlsx")
async def export_exam_results(exam_id: str, db: DbDep, user: TeacherOrSuperUser) -> Response:
    exam = await get_exam_for_actor(db, user, exam_id)
    if exam.status not in {
        ExamStatus.REVIEW.value,
        ExamStatus.PUBLISHED.value,
        ExamStatus.ARCHIVED.value,
    }:
        raise AppError(409, "wrong_state", "Results can only be exported after review starts")
    results = await _build_results(db, exam)
    rows: list[list[object]] = [
        ["Student Email", "Score", "Status", "Submitted At", "Re-entry Count", "Regraded"]
    ]
    for attempt in results["attempts"]:
        rows.append(
            [
                attempt["student_email"],
                attempt["score"],
                attempt["status"],
                attempt["submitted_at"] or "",
                attempt["re_entry_count"],
                "yes" if attempt["regraded"] else "no",
            ]
        )
    content = build_xlsx(rows)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="exam-{exam.id}-results.xlsx"'},
    )
