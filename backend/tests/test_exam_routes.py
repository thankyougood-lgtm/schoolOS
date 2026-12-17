import zipfile
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.db import new_id
from app.errors import AppError
from app.exams.state_machine import transition_exam
from app.models import (
    Answer,
    AttemptStatus,
    AuditEvent,
    Course,
    Exam,
    ExamAttempt,
    ExamStatus,
    Role,
    UserStatus,
)
from app.security.codes import verify_code

from .conftest import FakeAuthService
from .support import (
    create_attempt,
    create_course,
    create_exam,
    create_question,
    create_user,
    login,
)


async def test_teacher_creates_and_updates_own_course(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    login(client, auth_service, teacher)

    created = await client.post("/courses", json={"title": "Biology", "description": "Cells"})
    assert created.status_code == 201
    course_id = created.json()["id"]

    listed = await client.get("/courses")
    assert [c["id"] for c in listed.json()] == [course_id]

    patched = await client.patch(f"/courses/{course_id}", json={"title": "Advanced Biology"})
    assert patched.status_code == 200
    assert patched.json()["title"] == "Advanced Biology"


async def test_course_access_is_scoped_by_owner(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    other = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)

    login(client, auth_service, other)
    assert (await client.get(f"/courses/{course.id}")).status_code == 403
    assert (await client.patch(f"/courses/{course.id}", json={"title": "x"})).status_code == 403
    assert (await client.get("/courses")).json() == []

    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    login(client, auth_service, super_admin)
    assert (await client.get(f"/courses/{course.id}")).status_code == 200
    assert len((await client.get("/courses")).json()) == 1
    assert (
        await client.patch(f"/courses/{course.id}", json={"title": "Super edit"})
    ).status_code == 200


async def test_student_and_system_admin_cannot_use_course_routes(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    student = await create_user(session_factory, Role.STUDENT)
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)

    for actor in (student, system_admin):
        login(client, auth_service, actor)
        assert (await client.post("/courses", json={"title": "x"})).status_code == 403
        assert (await client.get("/courses")).status_code == 403
        assert (await client.get(f"/courses/{course.id}")).status_code == 403
        assert (await client.get(f"/courses/{course.id}/students")).status_code == 403


async def test_teacher_creates_exam_and_question_in_draft(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    login(client, auth_service, teacher)

    created = await client.post(
        "/exams",
        json={"course_id": course.id, "title": "Midterm", "duration_minutes": 45},
    )
    assert created.status_code == 201
    exam_id = created.json()["id"]
    assert created.json()["status"] == "draft"
    assert created.json()["duration_minutes"] == 45

    bad_duration = await client.post(
        "/exams",
        json={"course_id": course.id, "title": "Bad", "duration_minutes": 0},
    )
    assert bad_duration.status_code == 400
    assert bad_duration.json()["error"]["code"] == "validation_error"

    q = await client.post(
        f"/exams/{exam_id}/questions",
        json={
            "order": 1,
            "prompt": "2 + 2?",
            "options": ["3", "4"],
            "correct_option": 1,
            "points": 5,
        },
    )
    assert q.status_code == 201
    question_id = q.json()["id"]

    bad_q = await client.post(
        f"/exams/{exam_id}/questions",
        json={"order": 1, "prompt": "x", "options": ["a", "b"], "correct_option": 5},
    )
    assert bad_q.status_code == 400

    patched = await client.patch(
        f"/exams/{exam_id}/questions/{question_id}",
        json={"correct_option": 0, "points": 4},
    )
    assert patched.status_code == 200
    assert patched.json()["correct_option"] == 0

    listing = await client.get(f"/exams/{exam_id}/questions")
    assert len(listing.json()) == 1
    await client.delete(f"/exams/{exam_id}/questions/{question_id}")
    assert (await client.get(f"/exams/{exam_id}/questions")).json() == []


async def test_teacher_cannot_edit_exam_or_questions_outside_draft(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.SCHEDULED)
    question = await create_question(session_factory, exam)
    login(client, auth_service, teacher)

    patch_exam = await client.patch(f"/exams/{exam.id}", json={"title": "new"})
    assert patch_exam.status_code == 409
    assert patch_exam.json()["error"]["code"] == "wrong_state"

    add_q = await client.post(
        f"/exams/{exam.id}/questions",
        json={"order": 2, "prompt": "q", "options": ["a", "b"], "correct_option": 0},
    )
    assert add_q.status_code == 409

    patch_q = await client.patch(
        f"/exams/{exam.id}/questions/{question.id}", json={"correct_option": 1}
    )
    assert patch_q.status_code == 409

    delete_q = await client.delete(f"/exams/{exam.id}/questions/{question.id}")
    assert delete_q.status_code == 409


async def test_exam_routes_enforce_ownership_and_roles(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    other = await create_user(session_factory, Role.TEACHER)
    student = await create_user(session_factory, Role.STUDENT)
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course)
    other_course = await create_course(session_factory, other)

    login(client, auth_service, other)
    assert (await client.get(f"/exams/{exam.id}")).status_code == 403
    create_in_other_course = await client.post(
        "/exams",
        json={"course_id": course.id, "title": "x", "duration_minutes": 10},
    )
    assert create_in_other_course.status_code == 403
    assert (await client.get("/exams")).json() == []
    own_exam = await client.post(
        "/exams",
        json={"course_id": other_course.id, "title": "Mine", "duration_minutes": 10},
    )
    assert own_exam.status_code == 201
    assert len((await client.get("/exams")).json()) == 1

    for actor in (student, system_admin):
        login(client, auth_service, actor)
        assert (await client.get("/exams")).status_code == 403
        assert (await client.get(f"/exams/{exam.id}")).status_code == 403
        assert (await client.get(f"/exams/{exam.id}/questions")).status_code == 403
        assert (await client.get(f"/exams/{exam.id}/results")).status_code == 403
        assert (await client.get(f"/exams/{exam.id}/export.xlsx")).status_code == 403


async def test_lifecycle_endpoints_and_role_guards(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course)
    await create_question(session_factory, exam)

    login(client, auth_service, teacher)
    start = datetime.now(UTC) + timedelta(minutes=10)
    end = start + timedelta(hours=2)
    bad_schedule = await client.post(
        f"/exams/{exam.id}/schedule",
        json={
            "scheduled_start": end.isoformat(),
            "scheduled_end": start.isoformat(),
        },
    )
    assert bad_schedule.status_code == 400
    scheduled = await client.post(
        f"/exams/{exam.id}/schedule",
        json={
            "scheduled_start": start.isoformat(),
            "scheduled_end": end.isoformat(),
        },
    )
    assert scheduled.status_code == 200
    assert scheduled.json()["status"] == "scheduled"

    # Teacher cannot arm, start, end.
    assert (await client.post(f"/exams/{exam.id}/arm")).status_code == 403
    assert (await client.post(f"/exams/{exam.id}/start")).status_code == 403
    assert (await client.post(f"/exams/{exam.id}/end")).status_code == 403

    login(client, auth_service, super_admin)
    assert (await client.post(f"/exams/{exam.id}/start")).status_code == 409  # wrong_state
    assert (await client.post(f"/exams/{exam.id}/arm")).json()["status"] == "armed"
    armed_still = await client.get(f"/exams/{exam.id}")
    assert armed_still.json()["status"] == "armed"
    assert (await client.post(f"/exams/{exam.id}/start")).json()["status"] == "live"
    assert (await client.post(f"/exams/{exam.id}/end")).json()["status"] == "ended"

    login(client, auth_service, teacher)
    assert (await client.post(f"/exams/{exam.id}/review")).json()["status"] == "review"
    published = await client.post(f"/exams/{exam.id}/publish")
    assert published.json()["status"] == "published"
    assert published.json()["published_at"] is not None
    assert (await client.post(f"/exams/{exam.id}/archive")).json()["status"] == "archived"


async def test_no_automatic_start_even_when_window_passed(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    course = await create_course(session_factory, teacher)
    now = datetime.now(UTC)
    exam = await create_exam(
        session_factory,
        course,
        status=ExamStatus.ARMED,
        scheduled_start=now - timedelta(hours=2),
        scheduled_end=now - timedelta(hours=1),
    )

    login(client, auth_service, super_admin)
    assert (await client.get(f"/exams/{exam.id}")).json()["status"] == "armed"
    login(client, auth_service, teacher)
    assert (await client.post(f"/exams/{exam.id}/start")).status_code == 403


async def test_exam_code_and_reentry_code_are_hashed_and_never_returned(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, exam_code=None, reentry_code=None)

    login(client, auth_service, teacher)
    assert (await client.post(f"/exams/{exam.id}/exam-code")).status_code == 403
    reentry = await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "R3ENTRY"})
    assert reentry.status_code == 200
    assert "R3ENTRY" not in reentry.text
    assert reentry.json() == {"rotated": True}

    login(client, auth_service, super_admin)
    issued = await client.post(f"/exams/{exam.id}/exam-code")
    assert issued.status_code == 200
    assert issued.json() == {"issued": True}

    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        assert stored.exam_code_hash and stored.exam_code_hash != ""
        assert "R3ENTRY" not in stored.reentry_code_hash
        assert verify_code("R3ENTRY", stored.reentry_code_hash)
        old_hash = stored.reentry_code_hash

    # A re-entry code must not be the same value as the exam code.
    login(client, auth_service, teacher)
    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        from app.security.codes import hash_code

        stored.exam_code_hash = hash_code("SAMEVALUE")
        await session.commit()
    conflict = await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "SAMEVALUE"})
    assert conflict.status_code == 400
    assert conflict.json()["error"]["code"] == "validation_error"

    rotated = await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "NEWREENT"})
    assert rotated.status_code == 200
    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        assert stored.reentry_code_hash != old_hash
        assert verify_code("NEWREENT", stored.reentry_code_hash)
        audits = list(await session.scalars(select(AuditEvent)))
        assert any(a.action == "reentry_code.rotated" for a in audits)
        assert any(a.action == "exam_code.issued" for a in audits)
        assert all("R3ENTRY" not in str(a.metadata_) for a in audits)
        assert all("NEWREENT" not in str(a.metadata_) for a in audits)


async def test_extension_applies_to_cohort_and_is_audited(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    student = await create_user(session_factory, Role.STUDENT)
    course = await create_course(session_factory, teacher)
    now = datetime.now(UTC)
    exam = await create_exam(
        session_factory,
        course,
        status=ExamStatus.LIVE,
        duration_minutes=60,
        scheduled_end=now + timedelta(minutes=20),
    )
    attempt = await create_attempt(session_factory, exam, student, started_at=now)

    login(client, auth_service, teacher)
    assert (
        await client.post(f"/exams/{exam.id}/extend", json={"seconds": 60, "reason": "x"})
    ).status_code == 403

    login(client, auth_service, super_admin)
    extended = await client.post(
        f"/exams/{exam.id}/extend", json={"seconds": 600, "reason": "Fire alarm"}
    )
    assert extended.status_code == 200
    assert extended.json()["time_extension_seconds"] == 600

    login(client, auth_service, student)
    state = await client.get(f"/attempts/{attempt.id}")
    assert state.status_code == 200
    # 20 min window + 10 min extension = 30 min remaining, not the 60 min duration.
    assert 1790 <= state.json()["remaining_seconds"] <= 1800

    async with session_factory() as session:
        event = await session.scalar(select(AuditEvent).where(AuditEvent.action == "exam.extended"))
        assert event is not None
        assert event.actor_id == super_admin.id
        assert event.target_id == exam.id
        assert event.metadata_["seconds_added"] == 600
        assert event.metadata_["reason"] == "Fire alarm"


async def test_extension_rejected_when_not_live(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.ARMED)
    login(client, auth_service, super_admin)

    response = await client.post(
        f"/exams/{exam.id}/extend", json={"seconds": 60, "reason": "too early"}
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "wrong_state"


async def test_correction_regrades_all_attempts_and_is_audited(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    student1 = await create_user(session_factory, Role.STUDENT)
    student2 = await create_user(session_factory, Role.STUDENT)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.REVIEW)
    question = await create_question(session_factory, exam, correct_option=1, points=5)
    attempt1 = await create_attempt(
        session_factory, exam, student1, status=AttemptStatus.SUBMITTED, score=5
    )
    attempt2 = await create_attempt(
        session_factory, exam, student2, status=AttemptStatus.SUBMITTED, score=0
    )
    async with session_factory() as session:
        session.add_all(
            [
                Answer(
                    id=new_id(),
                    attempt_id=attempt1.id,
                    question_id=question.id,
                    selected_option=1,
                ),
                Answer(
                    id=new_id(),
                    attempt_id=attempt2.id,
                    question_id=question.id,
                    selected_option=0,
                ),
            ]
        )
        await session.commit()

    login(client, auth_service, teacher)
    corrected = await client.patch(
        f"/exams/{exam.id}/questions/{question.id}",
        json={"correct_option": 0},
    )
    assert corrected.status_code == 200
    assert corrected.json()["correct_option"] == 0
    assert corrected.json()["regraded_attempts"] == 2

    async with session_factory() as session:
        a1 = await session.get(ExamAttempt, attempt1.id)
        a2 = await session.get(ExamAttempt, attempt2.id)
        assert a1.score == 0 and a1.regraded is True
        assert a2.score == 5 and a2.regraded is True
        event = await session.scalar(
            select(AuditEvent).where(AuditEvent.action == "question.corrected")
        )
        assert event is not None
        assert event.actor_id == teacher.id
        assert event.metadata_["exam_id"] == exam.id
        assert event.metadata_["question_id"] == question.id
        assert event.metadata_["old_key"] == 1
        assert event.metadata_["new_key"] == 0
        assert event.metadata_["regraded_attempts"] == 2


async def test_correction_after_publish_updates_student_results(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    student = await create_user(session_factory, Role.STUDENT)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.PUBLISHED)
    exam.published_at = datetime.now(UTC)
    question = await create_question(session_factory, exam, correct_option=1, points=3)
    attempt = await create_attempt(
        session_factory, exam, student, status=AttemptStatus.SUBMITTED, score=0
    )
    async with session_factory() as session:
        stored_exam = await session.get(Exam, exam.id)
        stored_exam.published_at = datetime.now(UTC)
        session.add(
            Answer(
                id=new_id(),
                attempt_id=attempt.id,
                question_id=question.id,
                selected_option=0,
            )
        )
        await session.commit()

    login(client, auth_service, teacher)
    result = await client.patch(
        f"/exams/{exam.id}/questions/{question.id}", json={"correct_option": 0}
    )
    assert result.status_code == 200
    assert result.json()["regraded_attempts"] == 1

    login(client, auth_service, student)
    results = await client.get("/results")
    assert results.status_code == 200
    assert results.json()["results"][0]["score"] == 3


async def test_results_visibility_and_export(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    student = await create_user(session_factory, Role.STUDENT)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.LIVE)
    question = await create_question(session_factory, exam, correct_option=1, points=4)

    login(client, auth_service, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": "EXAMCODE"})
    assert started.status_code == 201
    attempt_id = started.json()["attempt_id"]
    await client.put(
        f"/attempts/{attempt_id}/answers/{question.id}",
        json={"selected_option": 1, "mutation_id": "m1"},
    )
    await client.post(f"/attempts/{attempt_id}/submit")

    # Results are hidden from the student before publication.
    assert (await client.get("/results")).json()["results"] == []

    login(client, auth_service, teacher)
    # Before exam end, results and export are not available.
    assert (await client.get(f"/exams/{exam.id}/results")).status_code == 409
    assert (await client.get(f"/exams/{exam.id}/export.xlsx")).status_code == 409

    login(client, auth_service, super_admin)
    await client.post(f"/exams/{exam.id}/end")
    login(client, auth_service, teacher)
    results = await client.get(f"/exams/{exam.id}/results")
    assert results.status_code == 200
    body = results.json()
    assert body["attempts"][0]["student_email"] == student.email
    assert body["attempts"][0]["score"] == 4
    assert body["question_stats"][0]["correct_count"] == 1
    assert body["question_stats"][0]["avg_time_on_task_ms"] >= 0

    super_results = await client.get(f"/exams/{exam.id}/results")
    assert super_results.status_code == 200

    await client.post(f"/exams/{exam.id}/review")

    export = await client.get(f"/exams/{exam.id}/export.xlsx")
    assert export.status_code == 200
    assert "spreadsheetml" in export.headers["content-type"]
    with zipfile.ZipFile(__import__("io").BytesIO(export.content)) as archive:
        sheet = archive.read("xl/worksheets/sheet1.xml").decode()
    assert student.email in sheet
    assert "Student Email" in sheet

    await client.post(f"/exams/{exam.id}/publish")

    login(client, auth_service, student)
    student_results = await client.get("/results")
    assert student_results.status_code == 200
    assert student_results.json()["results"][0]["score"] == 4
    assert student_results.json()["results"][0]["exam_id"] == exam.id


async def test_results_before_end_wrong_state_and_audit_log_access(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.DRAFT)

    login(client, auth_service, teacher)
    response = await client.get(f"/exams/{exam.id}/results")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "wrong_state"

    login(client, auth_service, super_admin)
    log = await client.get("/admin/audit")
    assert log.status_code == 200
    assert isinstance(log.json(), list)
    # Audit log is append-only: no mutation verbs.
    assert (await client.delete("/admin/audit")).status_code == 405
    assert (await client.patch("/admin/audit")).status_code == 405

    login(client, auth_service, system_admin)
    assert (await client.get("/admin/audit")).status_code == 403


async def test_architecture_guard_prevents_direct_invalid_transitions() -> None:
    course_id = new_id()
    exam = Exam(
        id=new_id(),
        course_id=course_id,
        title="X",
        duration_minutes=10,
        status=ExamStatus.DRAFT.value,
    )
    with __import__("pytest").raises(AppError) as exc:
        transition_exam(exam, ExamStatus.ARCHIVED, actor_role=Role.SUPER_ADMIN)
    assert exc.value.code == "wrong_state"
    assert Course is not None
    assert UserStatus.ACTIVE.value == "active"
