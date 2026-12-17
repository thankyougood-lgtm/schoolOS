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

from .conftest import FakeAuthService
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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)

    login(client, auth_service, teacher)
    blocked = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert blocked.status_code == 403

    draft = await create_exam(
        session_factory, await create_course(session_factory, teacher), status=ExamStatus.DRAFT
    )
    login(client, auth_service, student)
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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)

    for bad_code in ("WRONG", "REENTRY1"):
        response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": bad_code})
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "exam_code_invalid"


async def test_start_attempt_response_and_clipping(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    now = datetime.now(UTC)
    scheduled_end = now + timedelta(minutes=10)
    _teacher, exam, _ = await _live_exam(
        session_factory, duration_minutes=60, scheduled_end=scheduled_end
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)

    response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert response.status_code == 201
    body = response.json()
    assert body["clipped"] is True
    assert body["duration_seconds"] == body["remaining_seconds"]
    assert 590 <= body["remaining_seconds"] <= 600
    assert body["server_time"]
    assert body["attempt_id"]


async def test_start_attempt_not_clipped_when_window_is_long(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory, duration_minutes=30)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)

    response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert response.status_code == 201
    assert response.json()["clipped"] is False
    assert 1790 <= response.json()["remaining_seconds"] <= 1800


async def test_closed_window_rejects_start(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    now = datetime.now(UTC)
    _teacher, exam, _ = await _live_exam(
        session_factory,
        duration_minutes=30,
        scheduled_end=now - timedelta(minutes=1),
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)

    response = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "exam_ended"


async def test_one_active_attempt_blocks_concurrent_session_and_records_away(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)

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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)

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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    other = await create_user(session_factory, Role.STUDENT)
    attempt = await create_attempt(session_factory, exam, student, started_at=datetime.now(UTC))

    login(client, auth_service, other)
    assert (await client.get(f"/attempts/{attempt.id}")).status_code == 403
    response = await client.put(f"/attempts/{attempt.id}/answers/x", json={"mutation_id": "m"})
    assert response.status_code == 403
    assert (await client.post(f"/attempts/{attempt.id}/submit")).status_code == 403


async def test_answer_mutation_is_idempotent_and_server_timed(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)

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
    client, auth_service: FakeAuthService, session_factory, monkeypatch
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    other_exam = await create_exam(
        session_factory,
        await create_course(session_factory, await create_user(session_factory, Role.TEACHER)),
        status=ExamStatus.LIVE,
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)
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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    second_question = await create_question(
        session_factory, exam, order=2, correct_option=0, points=3
    )
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)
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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)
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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)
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
    client, auth_service: FakeAuthService, session_factory
) -> None:
    _teacher, exam, _ = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    response = await client.post(f"/attempts/{attempt_id}/reentry", json={"code": "REENTRY1"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "wrong_state"


async def test_reentry_after_exam_end_reports_exam_over(
    client, auth_service: FakeAuthService, session_factory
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

    login(client, auth_service, student)
    response = await client.post(f"/attempts/{attempt.id}/reentry", json={"code": "REENTRY1"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "exam_ended"


async def test_expired_attempt_is_force_submitted_server_side(
    client, auth_service: FakeAuthService, session_factory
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

    login(client, auth_service, student)
    response = await client.get(f"/attempts/{attempt.id}")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "exam_ended"

    async with session_factory() as session:
        stored = await session.get(ExamAttempt, attempt.id)
        assert stored.status == AttemptStatus.FORCE_SUBMITTED.value
        assert stored.submitted_at is not None
        assert stored.score == 5


async def test_exam_end_force_submits_all_active_attempts(
    client, auth_service: FakeAuthService, session_factory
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
    login(client, auth_service, super_admin)
    ended = await client.post(f"/exams/{exam.id}/end")
    assert ended.status_code == 200
    assert ended.json()["status"] == "ended"

    async with session_factory() as session:
        s1 = await session.get(ExamAttempt, a1.id)
        s2 = await session.get(ExamAttempt, a2.id)
        assert s1.status == "force_submitted" and s1.score == 5
        assert s2.status == "force_submitted"

    login(client, auth_service, student1)
    assert (await client.get(f"/attempts/{a1.id}")).json()["error"]["code"] == "exam_ended"


@pytest.mark.parametrize("bad_mutation", [None, ""])
async def test_answer_mutation_requires_mutation_id(
    client, auth_service: FakeAuthService, session_factory, bad_mutation
) -> None:
    _teacher, exam, question = await _live_exam(session_factory)
    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    attempt_id = started.json()["attempt_id"]

    body = {"selected_option": 0}
    if bad_mutation is not None:
        body["mutation_id"] = bad_mutation
    response = await client.put(f"/attempts/{attempt_id}/answers/{question.id}", json=body)
    assert response.status_code == 400
