from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.db import new_id
from app.models import (
    Answer,
    AttemptStatus,
    AuditEvent,
    AwayEvent,
    ExamAttempt,
    ExamStatus,
    Role,
)
from app.security.tokens import verify_resumption_token

from .support import (
    create_attempt,
    create_course,
    create_exam,
    create_question,
    create_user,
    login,
)


async def _live_exam(session_factory, *, duration_minutes=60, scheduled_end=None):
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(
        session_factory,
        course,
        status=ExamStatus.LIVE,
        duration_minutes=duration_minutes,
        scheduled_end=scheduled_end,
    )
    question = await create_question(session_factory, exam, correct_option=1, points=5)
    return teacher, exam, question


async def test_start_attempt_requires_student_and_live_exam(
    client, session_factory
) -> None:
    teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)

    login(client, teacher)
    blocked = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert blocked.status_code == 403

    draft = await create_exam(
        session_factory, await create_course(session_factory, teacher), status=ExamStatus.DRAFT
    )
    login(client, student)
    not_live = await client.post(f"/attempts/start/{draft.id}", json={"exam_code": "EXAMCODE"})
    assert not_live.status_code == 409
    assert not_live.json()["error"]["code"] == "wrong_state"

    ended = await create_exam(
        session_factory, await create_course(session_factory, teacher), status=ExamStatus.ENDED
    )
    ended_response = await client.post(
        f"/attempts/start/{ended.id}", json={"exam_code": "EXAMCODE"}
    )
    assert ended_response.status_code == 409
    assert ended_response.json()["error"]["code"] == "exam_ended"


async def test_start_attempt_validates_codes_and_never_accepts_reentry_code(
    client, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)

    for bad_code in ("WRONG", "REENTRY1"):
        response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": bad_code})
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "exam_code_invalid"


async def test_start_attempt_response_and_clipping(
    client, session_factory
) -> None:
    now = datetime.now(UTC)
    scheduled_end = now + timedelta(minutes=10)
    _teacher, exam, _ = await _live_exam(
        session_factory, duration_minutes=60, scheduled_end=scheduled_end
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)

    response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert response.status_code == 201
    body = response.json()
    assert body["clipped"] is True
    assert body["duration_seconds"] == body["remaining_seconds"]
    assert 590 <= body["remaining_seconds"] <= 600
    assert body["server_time"]
    assert body["attempt_id"]


async def test_start_attempt_not_clipped_when_window_is_long(
    client, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory, duration_minutes=30)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)

    response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert response.status_code == 201
    assert response.json()["clipped"] is False
    assert 1790 <= response.json()["remaining_seconds"] <= 1800


async def test_closed_window_rejects_start(
    client, session_factory
) -> None:
    now = datetime.now(UTC)
    _teacher, exam, _ = await _live_exam(
        session_factory,
        duration_minutes=30,
        scheduled_end=now - timedelta(minutes=1),
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)

    response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "exam_ended"


async def test_one_active_attempt_blocks_concurrent_session_and_records_away(
    client, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)

    first = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert first.status_code == 201
    attempt_id = first.json()["attempt_id"]

    second = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "attempt_locked"

    async with session_factory() as session:
        events = list(
            await session.scalars(select(AwayEvent).where(AwayEvent.attempt_id == attempt_id))
        )
        assert len(events) == 1
        assert events[0].type == "concurrent_session"
        active = await session.scalar(select(ExamAttempt).where(ExamAttempt.exam_id == exam.id))
        assert active is not None


async def test_get_attempt_hides_answer_keys_and_returns_server_time(
    client, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)

    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]
    state = await client.get(f"/attempts/{attempt_id}")
    assert state.status_code == 200
    body = state.json()
    assert body["server_time"]
    assert body["remaining_seconds"] > 0
    assert body["questions"][0]["id"] == question.id
    assert "correct_option" not in body["questions"][0]


async def test_other_student_cannot_read_attempt(
    client, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    other = await create_user(session_factory, Role.STUDENT)
    attempt = await create_attempt(session_factory, exam, student, started_at=datetime.now(UTC))

    login(client, other)
    assert (await client.get(f"/attempts/{attempt.id}")).status_code == 403
    response = await client.put(f"/attempts/{attempt.id}/answers/x", json={"mutation_id": "m"})
    assert response.status_code == 403
    assert (await client.post(f"/attempts/{attempt.id}/submit")).status_code == 403


async def test_answer_mutation_is_idempotent_and_server_timed(
    client, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)

    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    first = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 1, "mutation_id": "m1"},
    )
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["selected_option"] == 1
    assert first_body["first_answered_at"] is not None
    assert first_body["server_time"]
    assert first_body["remaining_seconds"] > 0

    # Retry with the same mutation id must return the same stored answer.
    replay = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 0, "mutation_id": "m1"},
    )
    assert replay.status_code == 200
    assert replay.json()["selected_option"] == 1
    assert replay.json()["last_changed_at"] == first_body["last_changed_at"]

    second = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 0, "flagged": True, "mutation_id": "m2"},
    )
    assert second.status_code == 200
    assert second.json()["selected_option"] == 0
    assert second.json()["flagged"] is True
    assert second.json()["first_answered_at"] == first_body["first_answered_at"]

    cleared = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": None, "flagged": False, "mutation_id": "m3"},
    )
    assert cleared.status_code == 200
    assert cleared.json()["selected_option"] is None
    assert cleared.json()["flagged"] is False

    async with session_factory() as session:
        answers = list(await session.scalars(select(Answer)))
        assert len(answers) == 1


async def test_answer_mutation_time_on_task_and_validation(
    client, session_factory, monkeypatch
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    other_exam = await create_exam(
        session_factory,
        await create_course(session_factory, await create_user(session_factory, Role.TEACHER)),
        status=ExamStatus.LIVE,
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    clock = [datetime.now(UTC)]

    def fake_utcnow() -> datetime:
        return clock[0]

    import app.attempts.router as attempts_router

    monkeypatch.setattr(attempts_router, "utcnow", fake_utcnow)

    out_of_range = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 9, "mutation_id": "bad"},
    )
    assert out_of_range.status_code == 400

    first = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 1, "mutation_id": "m1"},
    )
    assert first.status_code == 200

    clock[0] = clock[0] + timedelta(seconds=3)
    second = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 0, "mutation_id": "m2"},
    )
    assert second.json()["time_on_task_ms"] == 3000
    assert second.json()["last_changed_at"] != first.json()["last_changed_at"]

    assert (
        await client.put(
            f"/attempts/{attempt_id}/answers/{new_id()}",
            json={"selected_option": 0, "mutation_id": "m3"},
        )
    ).status_code == 404
    assert (
        await client.put(
            f"/attempts/{attempt_id}/answers/{other_exam.id}",
            json={"selected_option": 0, "mutation_id": "m4"},
        )
    ).status_code == 404


async def test_submit_grades_attempt_and_hides_score(
    client, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    second_question = await create_question(
        session_factory, exam, order=2, correct_option=0, points=3
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 1, "mutation_id": "m1"},
    )
    await client.put(
        f"/attempts/{attempt_id}/answers/{second_question.id}",
        json={"selected_option": 2, "mutation_id": "m2"},
    )
    submitted = await client.post(f"/attempts/{attempt_id}/submit")
    assert submitted.status_code == 200
    assert submitted.json()["status"] == "submitted"
    assert "score" not in submitted.json()

    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.score == 5
        assert stored.submitted_at is not None

    # A second submit or read after submission is rejected.
    assert (await client.post(f"/attempts/{attempt_id}/submit")).status_code == 409
    assert (await client.get(f"/attempts/{attempt_id}")).status_code == 409
    # A submitted student cannot start a new attempt for the same exam.
    again = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert again.status_code == 409


async def test_away_event_locks_attempt_until_reentry(
    client, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    away = await client.post(f"/attempts/{attempt_id}/away", json={"type": "visibility_hidden"})
    assert away.status_code == 200
    assert away.json()["status"] == "reentry_required"
    assert away.json()["lapsed_at"] is not None
    assert "server_time" in away.json()

    for method, path, kwargs in [
        ("get", f"/attempts/{attempt_id}", {}),
        (
            "put",
            f"/attempts/{attempt_id}/answers/{question.id}",
            {"json": {"selected_option": 1, "mutation_id": "m1"}},
        ),
        ("post", f"/attempts/{attempt_id}/submit", {}),
    ]:
        response = await getattr(client, method)(path, **kwargs)
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "reentry_required"
        assert "questions" not in response.json()

    # Starting again is also blocked with reentry_required.
    restart = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert restart.status_code == 409
    assert restart.json()["error"]["code"] == "reentry_required"


async def test_reentry_rejects_exam_code_and_rate_limits_failures(
    client, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]
    await client.post(f"/attempts/{attempt_id}/away", json={"type": "blur"})

    # The exam code is not a re-entry code.
    exam_code_try = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "EXAMCODE"})
    assert exam_code_try.status_code == 400
    assert exam_code_try.json()["error"]["code"] == "reentry_code_invalid"

    for _ in range(3):
        failed = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "WRONG"})
        assert failed.status_code == 400
        assert failed.json()["error"]["code"] == "reentry_code_invalid"

    limited = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "WRONG"})
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "reentry_rate_limited"

    # Even the correct code is rejected while the lock is active.
    still_locked = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert still_locked.status_code == 429

    async with session_factory() as session:
        events = list(
            await session.scalars(select(AuditEvent).where(AuditEvent.action == "reentry.failed"))
        )
        assert len(events) == 5
        assert all("WRONG" not in str(e.metadata_) for e in events)
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.reentry_locked_until is not None
        # Expire the lock to test recovery.
        stored.reentry_locked_until = datetime.now(UTC) - timedelta(seconds=1)
        await session.commit()

    success = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert success.status_code == 200
    body = success.json()
    assert body["remaining_seconds"] > 0
    assert body["server_time"]
    assert verify_resumption_token(body["resumption_token"], "dev-change-me") is not None

    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.status == "in_progress"
        assert stored.re_entry_count == 1
        assert stored.reentry_failed_attempts == 0
        assert stored.lapsed_at is None
        success_event = await session.scalar(
            select(AuditEvent).where(AuditEvent.action == "reentry.success")
        )
        assert success_event is not None
        assert success_event.metadata_["re_entry_count"] == 1
        away = await session.scalar(select(AwayEvent))
        assert away.resumed_at is not None

    resume = await client.get(f"/attempts/{attempt_id}")
    assert resume.status_code == 200


async def test_reentry_wrong_state_when_not_lapsed(
    client, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    response = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "wrong_state"


async def test_reentry_after_exam_end_reports_exam_over(
    client, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    attempt = await create_attempt(
        session_factory,
        exam,
        student,
        status=AttemptStatus.REENTRY_REQUIRED,
    )
    async with session_factory() as session:
        stored_exam = await session.get(type(exam), exam.id)
        stored_exam.status = ExamStatus.ENDED.value
        await session.commit()

    login(client, student)
    response = await client.post(f"/attempts/{attempt.id}/reentry", json={"code": "REENTRY1"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "exam_ended"


async def test_expired_attempt_is_force_submitted_server_side(
    client, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory, duration_minutes=10)
    student = await create_user(session_factory, Role.STUDENT)
    attempt = await create_attempt(
        session_factory,
        exam,
        student,
        started_at=datetime.now(UTC) - timedelta(minutes=15),
    )
    async with session_factory() as session:
        session.add(
            Answer(
                id=new_id(),
                attempt_id=attempt.id,
                question_id=question.id,
                selected_option=1,
            )
        )
        await session.commit()

    login(client, student)
    response = await client.get(f"/attempts/{attempt.id}")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "exam_ended"

    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt.id)
        assert stored.status == AttemptStatus.FORCE_SUBMITTED.value
        assert stored.submitted_at is not None
        assert stored.score == 5


async def test_exam_end_force_submits_all_active_attempts(
    client, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student1 = await create_user(session_factory, Role.STUDENT)
    student2 = await create_user(session_factory, Role.STUDENT)
    a1 = await create_attempt(session_factory, exam, student1, started_at=datetime.now(UTC))
    a2 = await create_attempt(
        session_factory,
        exam,
        student2,
        status=AttemptStatus.REENTRY_REQUIRED,
        started_at=datetime.now(UTC),
    )
    async with session_factory() as session:
        session.add(
            Answer(
                id=new_id(),
                attempt_id=a1.id,
                question_id=question.id,
                selected_option=1,
            )
        )
        await session.commit()

    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    login(client, super_admin)
    ended = await client.post(f"/exams/{exam.id}/end")
    assert ended.status_code == 200
    assert ended.json()["status"] == "ended"

    async with session_factory() as session:
        s1 = await session.get(ExamAttempt, a1.id)
        s2 = await session.get(ExamAttempt, a2.id)
        assert s1.status == "force_submitted" and s1.score == 5
        assert s2.status == "force_submitted"

    login(client, student1)
    assert (await client.get(f"/attempts/{a1.id}")).json()["error"]["code"] == "exam_ended"


@pytest.mark.parametrize("bad_mutation", [None, ""])
async def test_answer_mutation_requires_mutation_id(
    client, session_factory, bad_mutation
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    body = {"selected_option": 0}
    if bad_mutation is not None:
        body["mutation_id"] = bad_mutation
    response = await client.put(f"/attempts/{attempt_id}/answers/{question.id}", json=body)
    assert response.status_code == 400


async def test_student_section_and_grade_targeting(client, session_factory) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(
        session_factory,
        course,
        status=ExamStatus.LIVE,
        target_grades=["Grade 10"],
        target_sections=["A", "C"],
    )
    await create_question(session_factory, exam)
    target = await create_user(
        session_factory, Role.STUDENT, grade="Grade 10", section="A"
    )
    wrong_section = await create_user(
        session_factory, Role.STUDENT, grade="Grade 10", section="B"
    )
    wrong_grade = await create_user(
        session_factory, Role.STUDENT, grade="Grade 11", section="A"
    )

    login(client, target)
    available = await client.get("/attempts/available")
    assert [e["id"] for e in available.json()] == [exam.id]
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert started.status_code == 201

    for student in (wrong_section, wrong_grade):
        login(client, student)
        assert (await client.get("/attempts/available")).json() == []
        blocked = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
        assert blocked.status_code == 403
        assert blocked.json()["error"]["code"] == "forbidden"


async def test_away_freezes_timer_until_reentry(client, session_factory, monkeypatch) -> None:
    _teacher, exam, question = await _live_exam(
        session_factory,
        duration_minutes=10,
        scheduled_end=datetime.now(UTC) + timedelta(hours=2),
    )
    student = await create_user(session_factory, Role.STUDENT, grade="Grade 10", section="A")
    login(client, student)

    clock = [datetime.now(UTC)]

    def fake_utcnow() -> datetime:
        return clock[0]

    import app.attempts.router as attempts_router

    monkeypatch.setattr(attempts_router, "utcnow", fake_utcnow)

    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]
    assert 590 <= started.json()["remaining_seconds"] <= 600

    # One minute into the exam the student leaves; the timer stops.
    clock[0] += timedelta(minutes=1)
    away = await client.post(f"/attempts/{attempt_id}/away", json={"type": "visibility_hidden"})
    assert away.json()["status"] == "reentry_required"

    # Well past the original 10-minute deadline, the attempt is still waiting,
    # not force-submitted.
    clock[0] += timedelta(minutes=14)
    locked = await client.get(f"/attempts/{attempt_id}")
    assert locked.status_code == 409
    assert locked.json()["error"]["code"] == "reentry_required"
    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.status == AttemptStatus.REENTRY_REQUIRED.value

    resumed = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert resumed.status_code == 200
    body = resumed.json()
    # 9 of the 10 minutes were left when the timer stopped.
    assert 535 <= body["remaining_seconds"] <= 545

    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.status == AttemptStatus.IN_PROGRESS.value
        assert stored.paused_seconds == 14 * 60

    # The deadline moved by the paused time, so the answer is accepted.
    saved = await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 1, "mutation_id": "m1"},
    )
    assert saved.status_code == 200
    assert saved.json()["remaining_seconds"] > 500


async def test_live_monitor_and_nullify_attempt(client, session_factory) -> None:
    teacher, exam, _question = await _live_exam(session_factory)
    other_teacher = await create_user(session_factory, Role.TEACHER)
    student = await create_user(
        session_factory, Role.STUDENT, grade="Grade 10", section="B"
    )
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]
    await client.post(f"/attempts/{attempt_id}/away", json={"type": "blur"})

    login(client, other_teacher)
    assert (await client.get(f"/exams/{exam.id}/live-monitor")).status_code == 403
    assert (
        await client.post(f"/exams/{exam.id}/attempts/{attempt_id}/invalidate")
    ).status_code == 403

    login(client, teacher)
    monitor = await client.get(f"/exams/{exam.id}/live-monitor")
    assert monitor.status_code == 200
    rows = monitor.json()["students"]
    assert len(rows) == 1
    assert rows[0]["status"] == "reentry_required"
    assert rows[0]["grade"] == "Grade 10"
    assert rows[0]["section"] == "B"
    assert len(rows[0]["away_events"]) == 1

    nullified = await client.post(f"/exams/{exam.id}/attempts/{attempt_id}/invalidate")
    assert nullified.status_code == 200
    assert nullified.json()["status"] == "invalidated"
    assert nullified.json()["score"] == 0

    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.status == AttemptStatus.INVALIDATED.value
        assert stored.score == 0
        audit = await session.scalar(
            select(AuditEvent).where(AuditEvent.action == "attempt.invalidated")
        )
        assert audit is not None
        assert audit.target_id == attempt_id

    login(client, student)
    blocked = await client.get(f"/attempts/{attempt_id}")
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "attempt_invalidated"

    # Nullified attempts are not force-submitted or scored when the exam ends.
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    login(client, super_admin)
    await client.post(f"/exams/{exam.id}/end")
    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.status == AttemptStatus.INVALIDATED.value
        assert stored.score == 0


async def test_away_when_exam_window_ends_is_force_submitted(
    client, session_factory, monkeypatch
) -> None:
    now = datetime.now(UTC)
    teacher, exam, question = await _live_exam(
        session_factory,
        duration_minutes=10,
        scheduled_end=now + timedelta(minutes=5),
    )
    student = await create_user(session_factory, Role.STUDENT, grade="Grade 10", section="A")
    login(client, student)

    clock = [now]

    def fake_utcnow() -> datetime:
        return clock[0]

    import app.attempts.router as attempts_router
    import app.exams.router as exams_router

    monkeypatch.setattr(attempts_router, "utcnow", fake_utcnow)
    monkeypatch.setattr(exams_router, "utcnow", fake_utcnow)

    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]
    await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 1, "mutation_id": "m1"},
    )
    clock[0] += timedelta(minutes=1)
    await client.post(f"/attempts/{attempt_id}/away", json={"type": "blur"})

    # The window closes while the student is still away. The frozen personal
    # timer must not keep the attempt alive past the window.
    clock[0] = now + timedelta(minutes=6)
    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        stored.reentry_locked_until = now + timedelta(minutes=30)
        await session.commit()

    login(client, teacher)
    monitor = await client.get(f"/exams/{exam.id}/live-monitor")
    assert monitor.status_code == 200
    row = monitor.json()["students"][0]
    assert row["status"] == "reentry_required"
    assert row["remaining_seconds"] == 0

    login(client, student)
    # Window over beats the rate-limit lock: the attempt is settled, not stuck.
    reentry = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert reentry.status_code == 409
    assert reentry.json()["error"]["code"] == "exam_ended"

    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt_id)
        assert stored.status == AttemptStatus.FORCE_SUBMITTED.value
        assert stored.submitted_at is not None
        assert stored.score == 5

    again = await client.get(f"/attempts/{attempt_id}")
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "exam_ended"


async def test_nullify_while_away_blocks_reentry_and_hides_result(
    client, session_factory
) -> None:
    teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT, grade="Grade 10", section="A")
    login(client, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]
    await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 1, "mutation_id": "m1"},
    )
    await client.post(f"/attempts/{attempt_id}/away", json={"type": "blur"})

    login(client, teacher)
    nullified = await client.post(f"/exams/{exam.id}/attempts/{attempt_id}/invalidate")
    assert nullified.status_code == 200
    assert nullified.json()["status"] == "invalidated"
    # Nullifying again is safe and does not write a second audit event.
    assert (
        await client.post(f"/exams/{exam.id}/attempts/{attempt_id}/invalidate")
    ).status_code == 200

    async with session_factory() as session:
        audits = list(
            await session.scalars(
                select(AuditEvent).where(AuditEvent.action == "attempt.invalidated")
            )
        )
        assert len(audits) == 1

    login(client, student)
    # Re-entry with the correct code must not resume a nullified attempt.
    reentry = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert reentry.status_code == 409
    assert reentry.json()["error"]["code"] == "attempt_invalidated"
    away = await client.post(f"/attempts/{attempt_id}/away", json={"type": "blur"})
    assert away.status_code == 409
    assert away.json()["error"]["code"] == "attempt_invalidated"
    restart = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert restart.status_code == 409
    assert restart.json()["error"]["code"] == "attempt_invalidated"

    # Finish the exam, publish results, and confirm the nullified attempt is
    # not shown to the student but is visible to the teacher as invalidated.
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    login(client, super_admin)
    await client.post(f"/exams/{exam.id}/end")
    login(client, teacher)
    assert (await client.post(f"/exams/{exam.id}/review")).status_code == 200
    assert (await client.post(f"/exams/{exam.id}/publish")).status_code == 200

    login(client, student)
    results = (await client.get("/results")).json()["results"]
    assert results == []
    # After the exam ends, re-entry still reports the nullified attempt.
    ended_reentry = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert ended_reentry.status_code == 409
    assert ended_reentry.json()["error"]["code"] == "attempt_invalidated"

    login(client, teacher)
    rows = (await client.get(f"/exams/{exam.id}/results")).json()["attempts"]
    assert len(rows) == 1
    assert rows[0]["status"] == "invalidated"
    assert rows[0]["score"] == 0
