from app.db import new_id
from app.models import (
    AttemptStatus,
    Exam,
    ExamStatus,
    Role,
)

from .conftest import FakeAuthService
from .support import (
    create_attempt,
    create_course,
    create_exam,
    create_question,
    create_user,
    login,
)


async def test_practice_bank_only_serves_archived_exams(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    archived = await create_exam(session_factory, course, status=ExamStatus.ARCHIVED, title="Old")
    await create_question(session_factory, archived, correct_option=1)
    blocked = []
    for status in (
        ExamStatus.DRAFT,
        ExamStatus.SCHEDULED,
        ExamStatus.ARMED,
        ExamStatus.LIVE,
        ExamStatus.ENDED,
        ExamStatus.REVIEW,
        ExamStatus.PUBLISHED,
    ):
        blocked.append(await create_exam(session_factory, course, status=status))

    student = await create_user(session_factory, Role.STUDENT)
    login(client, auth_service, student)
    listed = await client.get("/practice")
    assert listed.status_code == 200
    assert [e["id"] for e in listed.json()] == [archived.id]

    for exam in blocked:
        assert (await client.get(f"/practice/{exam.id}")).status_code == 409
        assert (
            await client.post(f"/practice/{exam.id}/grade", json={"answers": {}})
        ).status_code == 409

    detail = await client.get(f"/practice/{archived.id}")
    assert detail.status_code == 200
    question_id = detail.json()["questions"][0]["id"]
    assert "correct_option" not in detail.json()["questions"][0]

    graded = await client.post(f"/practice/{archived.id}/grade", json={"answers": {question_id: 1}})
    assert graded.status_code == 200
    assert graded.json()["total_score"] == 2
    assert graded.json()["results"][0]["is_correct"] is True

    wrong = await client.post(f"/practice/{archived.id}/grade", json={"answers": {question_id: 0}})
    assert wrong.json()["total_score"] == 0
    assert wrong.json()["results"][0]["correct_option"] == 1

    unknown = await client.post(f"/practice/{archived.id}/grade", json={"answers": {new_id(): 0}})
    assert unknown.status_code == 400
    out_of_range = await client.post(
        f"/practice/{archived.id}/grade", json={"answers": {question_id: 9}}
    )
    assert out_of_range.status_code == 400


async def test_practice_bank_requires_student_role(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.ARCHIVED)
    for role in (Role.TEACHER, Role.SUPER_ADMIN, Role.SYSTEM_ADMIN):
        actor = await create_user(session_factory, role)
        login(client, auth_service, actor)
        assert (await client.get("/practice")).status_code == 403
        assert (await client.get(f"/practice/{exam.id}")).status_code == 403


async def test_dispute_thread_is_append_only_and_locked_when_resolved(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    other_teacher = await create_user(session_factory, Role.TEACHER)
    student = await create_user(session_factory, Role.STUDENT)
    other_student = await create_user(session_factory, Role.STUDENT)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.PUBLISHED)
    question = await create_question(session_factory, exam)
    attempt = await create_attempt(session_factory, exam, student, status=AttemptStatus.SUBMITTED)

    login(client, auth_service, student)
    created = await client.post(
        "/disputes",
        json={"attempt_id": attempt.id, "question_id": question.id, "body": "Please check"},
    )
    assert created.status_code == 201
    dispute_id = created.json()["id"]
    assert created.json()["status"] == "open"
    assert created.json()["thread"][0]["body"] == "Please check"
    assert created.json()["thread"][0]["role"] == "student"

    login(client, auth_service, other_student)
    assert (await client.get(f"/disputes/{dispute_id}")).status_code == 403
    assert (await client.get("/disputes")).json() == []

    login(client, auth_service, other_teacher)
    assert (await client.get(f"/disputes/{dispute_id}")).status_code == 403
    assert (await client.get("/disputes")).json() == []
    assert (await client.post(f"/disputes/{dispute_id}/resolve")).status_code == 403

    login(client, auth_service, teacher)
    listed = await client.get("/disputes")
    assert len(listed.json()) == 1
    reply = await client.post(f"/disputes/{dispute_id}/messages", json={"body": "Looking into it"})
    assert reply.status_code == 200
    assert len(reply.json()["thread"]) == 2
    assert reply.json()["thread"][0]["body"] == "Please check"

    login(client, auth_service, student)
    follow_up = await client.post(f"/disputes/{dispute_id}/messages", json={"body": "Thanks"})
    assert len(follow_up.json()["thread"]) == 3

    login(client, auth_service, super_admin)
    assert (await client.get(f"/disputes/{dispute_id}")).status_code == 200
    resolved = await client.post(f"/disputes/{dispute_id}/resolve")
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"

    locked = await client.post(f"/disputes/{dispute_id}/messages", json={"body": "One more thing"})
    assert locked.status_code == 409
    assert locked.json()["error"]["code"] == "wrong_state"

    login(client, auth_service, teacher)
    assert (await client.post(f"/disputes/{dispute_id}/resolve")).status_code == 409


async def test_dispute_creation_rules_and_access(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    student = await create_user(session_factory, Role.STUDENT)
    other_student = await create_user(session_factory, Role.STUDENT)
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.PUBLISHED)
    await create_question(session_factory, exam)
    active = await create_attempt(session_factory, exam, student, status=AttemptStatus.IN_PROGRESS)
    submitted = await create_attempt(
        session_factory, exam, other_student, status=AttemptStatus.SUBMITTED
    )

    login(client, auth_service, student)
    early = await client.post("/disputes", json={"attempt_id": active.id, "body": "too soon"})
    assert early.status_code == 409
    assert early.json()["error"]["code"] == "wrong_state"

    not_mine = await client.post(
        "/disputes", json={"attempt_id": submitted.id, "body": "not my attempt"}
    )
    assert not_mine.status_code == 403

    bad_question = await client.post(
        "/disputes",
        json={"attempt_id": active.id, "question_id": new_id(), "body": "x"},
    )
    assert bad_question.status_code == 409  # attempt state checked first

    blank = await client.post("/disputes", json={"attempt_id": active.id, "body": "   "})
    assert blank.status_code == 400

    login(client, auth_service, system_admin)
    assert (await client.get("/disputes")).status_code == 403


async def test_verification_document_issue_and_public_view(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    student = await create_user(session_factory, Role.STUDENT, email="ada@example.com")
    teacher = await create_user(session_factory, Role.TEACHER)

    login(client, auth_service, student)
    issued = await client.post("/verification-docs")
    assert issued.status_code == 201
    body = issued.json()
    assert body["token"]
    assert body["token"] in body["url"]
    assert body["issued_at"]

    client.cookies.clear()
    viewed = await client.get(f"/verification/{body['token']}")
    assert viewed.status_code == 200
    assert viewed.json()["student_email"] == "ada@example.com"
    assert viewed.json()["issued_at"].startswith(body["issued_at"])

    tampered = await client.get(f"/verification/{body['token']}x")
    assert tampered.status_code == 404

    login(client, auth_service, teacher)
    assert (await client.post("/verification-docs")).status_code == 403
    assert (await client.get("/verification-docs")).status_code == 405


async def test_published_exam_still_serves_practice_only_after_archiving(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    student = await create_user(session_factory, Role.STUDENT)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, status=ExamStatus.PUBLISHED)
    await create_question(session_factory, exam)

    login(client, auth_service, student)
    assert (await client.get(f"/practice/{exam.id}")).status_code == 409

    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        stored.status = ExamStatus.ARCHIVED.value
        await session.commit()
    assert (await client.get(f"/practice/{exam.id}")).status_code == 200
