from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.base import WorkOSUser
from app.db import new_id
from app.models import (
    AttemptStatus,
    Course,
    Exam,
    ExamAttempt,
    ExamStatus,
    Question,
    Role,
    User,
    UserStatus,
)
from app.security.codes import hash_code


def login(client: AsyncClient, auth_service: Any, user: User) -> str:
    sealed = f"sealed-{user.id}"
    auth_service.sessions[sealed] = WorkOSUser(id=user.google_sub, email=user.email)
    client.cookies.set("wos_session", sealed)
    return sealed


async def create_user(
    session_factory: async_sessionmaker[AsyncSession],
    role: Role,
    email: str | None = None,
    status: UserStatus = UserStatus.ACTIVE,
) -> User:
    email = email or f"{role.value}-{new_id()[:8]}@example.com"
    user = User(
        id=new_id(),
        email=email,
        google_sub=f"sub-{new_id()}",
        role=role.value,
        status=status.value,
    )
    async with session_factory() as session:
        session.add(user)
        await session.commit()
    return user


async def create_course(
    session_factory: async_sessionmaker[AsyncSession],
    teacher: User,
    title: str = "Course",
) -> Course:
    course = Course(id=new_id(), teacher_id=teacher.id, title=title, description="desc")
    async with session_factory() as session:
        session.add(course)
        await session.commit()
    return course


async def create_exam(
    session_factory: async_sessionmaker[AsyncSession],
    course: Course,
    *,
    status: ExamStatus = ExamStatus.DRAFT,
    duration_minutes: int = 60,
    scheduled_start: datetime | None = None,
    scheduled_end: datetime | None = None,
    exam_code: str | None = "EXAMCODE",
    reentry_code: str | None = "REENTRY1",
    title: str = "Exam",
) -> Exam:
    now = datetime.now(UTC)
    exam = Exam(
        id=new_id(),
        course_id=course.id,
        title=title,
        duration_minutes=duration_minutes,
        scheduled_start=scheduled_start or now - timedelta(minutes=5),
        scheduled_end=scheduled_end or now + timedelta(hours=2),
        status=status.value,
        exam_code_hash=hash_code(exam_code) if exam_code else None,
        reentry_code_hash=hash_code(reentry_code) if reentry_code else None,
        time_extension_seconds=0,
    )
    async with session_factory() as session:
        session.add(exam)
        await session.commit()
    return exam


async def create_question(
    session_factory: async_sessionmaker[AsyncSession],
    exam: Exam,
    *,
    order: int = 1,
    prompt: str = "Question?",
    options: list[str] | None = None,
    correct_option: int = 0,
    points: int = 2,
) -> Question:
    question = Question(
        id=new_id(),
        exam_id=exam.id,
        order=order,
        prompt=prompt,
        options=options or ["A", "B", "C"],
        correct_option=correct_option,
        points=points,
    )
    async with session_factory() as session:
        session.add(question)
        await session.commit()
    return question


async def create_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    exam: Exam,
    student: User,
    *,
    status: AttemptStatus = AttemptStatus.IN_PROGRESS,
    started_at: datetime | None = None,
    score: int = 0,
) -> ExamAttempt:
    attempt = ExamAttempt(
        id=new_id(),
        exam_id=exam.id,
        student_id=student.id,
        started_at=started_at or datetime.now(UTC),
        status=status.value,
        re_entry_count=0,
        score=score,
    )
    async with session_factory() as session:
        session.add(attempt)
        await session.commit()
    return attempt
