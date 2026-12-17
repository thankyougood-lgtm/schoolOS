from sqlalchemy import select

from app.models import AuditEvent, Exam, ExamStatus, Role, UserStatus
from app.security.codes import verify_code

from .conftest import FakeAuthService
from .support import create_course, create_exam, create_user, login


async def test_super_admin_issues_and_views_exam_code(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, exam_code=None, reentry_code=None)

    login(client, auth_service, super_admin)
    before = await client.get(f"/exams/{exam.id}/exam-code")
    assert before.status_code == 404

    issued = await client.post(f"/exams/{exam.id}/exam-code")
    assert issued.status_code == 200
    assert issued.json() == {"issued": True}

    viewed = await client.get(f"/exams/{exam.id}/exam-code")
    assert viewed.status_code == 200
    code = viewed.json()["exam_code"]
    assert isinstance(code, str) and len(code) >= 8

    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        assert stored.exam_code_hash is not None
        assert code not in stored.exam_code_hash
        assert verify_code(code, stored.exam_code_hash)
        assert stored.exam_code_encrypted is not None
        assert code not in stored.exam_code_encrypted
        event = await session.scalar(
            select(AuditEvent).where(AuditEvent.action == "exam_code.viewed")
        )
        assert event is not None
        assert event.actor_id == super_admin.id
        assert event.target_id == exam.id
        assert code not in str(event.metadata_)


async def test_exam_code_view_is_super_admin_only(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    student = await create_user(session_factory, Role.STUDENT)
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course)

    login(client, auth_service, super_admin)
    assert (await client.post(f"/exams/{exam.id}/exam-code")).status_code == 200

    for actor in (teacher, student, system_admin):
        login(client, auth_service, actor)
        response = await client.get(f"/exams/{exam.id}/exam-code")
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "forbidden"


async def test_teacher_sets_and_views_reentry_code_and_rotates_it(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    other_teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, exam_code="EXAMCODE", reentry_code=None)

    login(client, auth_service, teacher)
    set_response = await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "FIRSTKEY"})
    assert set_response.status_code == 200
    assert "FIRSTKEY" not in set_response.text

    viewed = await client.get(f"/exams/{exam.id}/reentry-code")
    assert viewed.status_code == 200
    assert viewed.json()["reentry_code"] == "FIRSTKEY"

    rotated = await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "SECONDKEY"})
    assert rotated.status_code == 200
    assert (await client.get(f"/exams/{exam.id}/reentry-code")).json()[
        "reentry_code"
    ] == "SECONDKEY"

    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        assert verify_code("SECONDKEY", stored.reentry_code_hash)
        assert not verify_code("FIRSTKEY", stored.reentry_code_hash)
        assert "SECONDKEY" not in (stored.reentry_code_encrypted or "")

    login(client, auth_service, other_teacher)
    assert (await client.get(f"/exams/{exam.id}/reentry-code")).status_code == 403


async def test_reentry_code_viewed_by_super_admin_and_hidden_from_students(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    student = await create_user(session_factory, Role.STUDENT)
    system_admin = await create_user(session_factory, Role.SYSTEM_ADMIN)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, reentry_code=None)

    login(client, auth_service, teacher)
    await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "TEACHKEY"})

    login(client, auth_service, super_admin)
    response = await client.get(f"/exams/{exam.id}/reentry-code")
    assert response.status_code == 200
    assert response.json()["reentry_code"] == "TEACHKEY"

    for actor in (student, system_admin):
        login(client, auth_service, actor)
        assert (await client.get(f"/exams/{exam.id}/reentry-code")).status_code == 403

    async with session_factory() as session:
        event = await session.scalar(
            select(AuditEvent).where(AuditEvent.action == "reentry_code.viewed")
        )
        assert event is not None
        assert event.actor_id == super_admin.id
        assert "TEACHKEY" not in str(event.metadata_)


async def test_generated_reentry_code_can_be_viewed_and_matches_hash(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, reentry_code=None)
    login(client, auth_service, teacher)

    rotated = await client.post(f"/exams/{exam.id}/reentry-code")
    assert rotated.json() == {"rotated": True}
    code = (await client.get(f"/exams/{exam.id}/reentry-code")).json()["reentry_code"]
    assert len(code) >= 8
    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        assert verify_code(code, stored.reentry_code_hash)


async def test_reveal_fails_safely_when_encrypted_copy_is_missing(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course, reentry_code=None)
    login(client, auth_service, teacher)
    await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "SOMEKEY1"})

    async with session_factory() as session:
        stored = await session.get(Exam, exam.id)
        stored.reentry_code_encrypted = "not-a-valid-token"
        await session.commit()

    response = await client.get(f"/exams/{exam.id}/reentry-code")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "code_unavailable"
    assert "SOMEKEY1" not in response.text


async def test_student_facing_responses_never_include_codes(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    super_admin = await create_user(session_factory, Role.SUPER_ADMIN)
    student = await create_user(session_factory, Role.STUDENT)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(
        session_factory,
        course,
        status=ExamStatus.LIVE,
        exam_code=None,
        reentry_code=None,
    )

    login(client, auth_service, super_admin)
    await client.post(f"/exams/{exam.id}/exam-code")
    exam_code = (await client.get(f"/exams/{exam.id}/exam-code")).json()["exam_code"]

    login(client, auth_service, teacher)
    await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "HIDDENKEY"})
    reentry_code = (await client.get(f"/exams/{exam.id}/reentry-code")).json()["reentry_code"]

    login(client, auth_service, student)
    started = await client.post(f"/attempts/start/{exam.id}", json={"exam_code": exam_code})
    assert started.status_code == 201
    attempt_id = started.json()["attempt_id"]
    attempt_view = await client.get(f"/attempts/{attempt_id}")
    for response_text in (started.text, attempt_view.text):
        assert exam_code not in response_text
        assert reentry_code not in response_text


async def test_pending_teacher_cannot_view_reentry_code(
    client, auth_service: FakeAuthService, session_factory
) -> None:
    teacher = await create_user(session_factory, Role.TEACHER)
    pending = await create_user(session_factory, Role.TEACHER, status=UserStatus.PENDING)
    course = await create_course(session_factory, teacher)
    exam = await create_exam(session_factory, course)
    login(client, auth_service, teacher)
    await client.post(f"/exams/{exam.id}/reentry-code", json={"code": "HIDDENKEY"})

    login(client, auth_service, pending)
    response = await client.get(f"/exams/{exam.id}/reentry-code")
    assert response.status_code == 403
