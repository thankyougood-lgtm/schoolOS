from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db import new_id
from app.models import (
    Answer,
    AttemptStatus,
    AuditEvent,
    AwayEvent,
    Course,
    Dispute,
    Exam,
    ExamAttempt,
    ExamStatus,
    Question,
    Role,
    User,
    UserStatus,
    VerificationDoc,
)


def _user(role: Role, email: str = "user@example.com", sub: str = "sub_1") -> User:
    return User(
        id=new_id(),
        email=email,
        password_hash=sub,
        role=role.value,
        status=UserStatus.ACTIVE.value,
    )


async def test_exam_domain_entities_persist_and_reload(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    now = datetime(2026, 12, 16, 9, 0, tzinfo=UTC)
    teacher = _user(Role.TEACHER, "teacher@example.com", "sub_teacher")
    student = _user(Role.STUDENT, "student@example.com", "sub_student")

    async with session_factory() as session:
        session.add_all([teacher, student])
        await session.flush()

        course = Course(
            id=new_id(),
            teacher_id=teacher.id,
            title="Intro to Biology",
            description="Cell biology",
        )
        session.add(course)
        await session.flush()

        exam = Exam(
            id=new_id(),
            course_id=course.id,
            title="Midterm",
            duration_minutes=60,
            scheduled_start=now,
            scheduled_end=now + timedelta(hours=2),
            status=ExamStatus.DRAFT.value,
            exam_code_hash="exam-hash",
            reentry_code_hash="reentry-hash",
            published_at=None,
        )
        session.add(exam)
        await session.flush()

        question = Question(
            id=new_id(),
            exam_id=exam.id,
            order=1,
            prompt="Which organelle makes ATP?",
            options=["Nucleus", "Mitochondrion", "Ribosome"],
            correct_option=1,
            points=5,
        )
        session.add(question)
        await session.flush()

        attempt = ExamAttempt(
            id=new_id(),
            exam_id=exam.id,
            student_id=student.id,
            started_at=now,
            submitted_at=None,
            status=AttemptStatus.IN_PROGRESS.value,
            re_entry_count=0,
            lapsed_at=None,
        )
        session.add(attempt)
        await session.flush()

        answer = Answer(
            id=new_id(),
            attempt_id=attempt.id,
            question_id=question.id,
            selected_option=1,
            first_answered_at=now,
            last_changed_at=now,
            time_on_task_ms=1500,
            flagged=True,
        )
        away = AwayEvent(
            id=new_id(),
            attempt_id=attempt.id,
            type="blur",
            started_at=now,
            ended_at=now + timedelta(seconds=30),
            resumed_at=None,
        )
        audit = AuditEvent(
            id=new_id(),
            actor_id=teacher.id,
            action="exam.started",
            target_type="exam",
            target_id=exam.id,
            metadata={"exam": exam.id},
            created_at=now,
        )
        dispute = Dispute(
            id=new_id(),
            attempt_id=attempt.id,
            question_id=question.id,
            student_id=student.id,
            status="open",
            thread=[{"author_id": student.id, "body": "Please check Q1"}],
        )
        verification = VerificationDoc(
            id=new_id(),
            student_id=student.id,
            token="verification-token",
            issued_at=now,
        )
        session.add_all([answer, away, audit, dispute, verification])
        await session.commit()

    async with session_factory() as session:
        loaded_exam = await session.get(Exam, exam.id)
        loaded_question = await session.get(Question, question.id)
        loaded_answer = await session.get(Answer, answer.id)
        loaded_away = await session.get(AwayEvent, away.id)
        loaded_audit = await session.scalar(select(AuditEvent))
        loaded_dispute = await session.get(Dispute, dispute.id)
        loaded_verification = await session.get(VerificationDoc, verification.id)

        assert loaded_exam is not None
        assert loaded_exam.status == "draft"
        assert loaded_exam.exam_code_hash == "exam-hash"
        assert loaded_exam.published_at is None
        assert loaded_question is not None
        assert loaded_question.order == 1
        assert loaded_question.options == ["Nucleus", "Mitochondrion", "Ribosome"]
        assert loaded_question.correct_option == 1
        assert loaded_answer is not None
        assert loaded_answer.selected_option == 1
        assert loaded_answer.time_on_task_ms == 1500
        assert loaded_answer.flagged is True
        assert loaded_away is not None
        assert loaded_away.type == "blur"
        assert loaded_audit is not None
        assert loaded_audit.metadata_ == {"exam": exam.id}
        assert loaded_dispute is not None
        assert loaded_dispute.thread == [{"author_id": student.id, "body": "Please check Q1"}]
        assert loaded_verification is not None
        assert loaded_verification.token == "verification-token"


async def test_answer_is_unique_per_attempt_and_question(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    now = datetime.now(UTC)
    async with session_factory() as session:
        teacher = _user(Role.TEACHER)
        student = _user(Role.STUDENT, "student@example.com", "sub_student")
        session.add_all([teacher, student])
        await session.flush()
        course = Course(id=new_id(), teacher_id=teacher.id, title="Course", description="")
        session.add(course)
        await session.flush()
        exam = Exam(
            id=new_id(),
            course_id=course.id,
            title="Exam",
            duration_minutes=30,
            status=ExamStatus.DRAFT.value,
        )
        session.add(exam)
        await session.flush()
        question = Question(
            id=new_id(),
            exam_id=exam.id,
            order=1,
            prompt="Q",
            options=["A", "B"],
            correct_option=0,
            points=1,
        )
        attempt = ExamAttempt(
            id=new_id(),
            exam_id=exam.id,
            student_id=student.id,
            started_at=now,
            status=AttemptStatus.IN_PROGRESS.value,
        )
        session.add_all([question, attempt])
        await session.flush()
        session.add_all(
            [
                Answer(id=new_id(), attempt_id=attempt.id, question_id=question.id),
                Answer(id=new_id(), attempt_id=attempt.id, question_id=question.id),
            ]
        )

        with pytest.raises(IntegrityError):
            await session.commit()
