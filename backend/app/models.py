from datetime import date, datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, new_id, utcnow


class Role(StrEnum):
    STUDENT = "student"
    TEACHER = "teacher"
    SUPER_ADMIN = "super_admin"
    SYSTEM_ADMIN = "system_admin"


class UserStatus(StrEnum):
    PENDING = "pending"
    ACTIVE = "active"
    DISABLED = "disabled"


class ExamStatus(StrEnum):
    DRAFT = "draft"
    SCHEDULED = "scheduled"
    ARMED = "armed"
    LIVE = "live"
    ENDED = "ended"
    REVIEW = "review"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class AttemptStatus(StrEnum):
    IN_PROGRESS = "in_progress"
    REENTRY_REQUIRED = "reentry_required"
    SUBMITTED = "submitted"
    FORCE_SUBMITTED = "force_submitted"
    INVALIDATED = "invalidated"


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    phone: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    grade: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    section: Mapped[str] = mapped_column(String(8), nullable=False, default="")
    guardian_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    guardian_phone: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    father_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    role: Mapped[str] = mapped_column(String(32), nullable=False, default=Role.STUDENT.value)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default=UserStatus.PENDING.value
    )
    # Incremented on logout so previously issued JWTs stop working.
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class Course(Base):
    __tablename__ = "courses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    teacher_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")


class Exam(Base):
    __tablename__ = "exams"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    course_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("courses.id"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    scheduled_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    scheduled_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default=ExamStatus.DRAFT.value, index=True
    )
    exam_code_hash: Mapped[str | None] = mapped_column(String(255))
    reentry_code_hash: Mapped[str | None] = mapped_column(String(255))
    exam_code_encrypted: Mapped[str | None] = mapped_column(String(512))
    reentry_code_encrypted: Mapped[str | None] = mapped_column(String(512))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    time_extension_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Empty lists mean no restriction (legacy exams); new exams always set both.
    target_grades: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    target_sections: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    exam_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exams.id"), nullable=False, index=True
    )
    # "order" is a reserved word in SQL, so the column is quoted by SQLAlchemy.
    order: Mapped[int] = mapped_column("order", Integer, nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    # MCQ only: list of option texts; correct_option is the zero-based index into options.
    options: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    correct_option: Mapped[int] = mapped_column(Integer, nullable=False)
    points: Mapped[int] = mapped_column(Integer, nullable=False, default=1)


class ExamAttempt(Base):
    __tablename__ = "exam_attempts"
    __table_args__ = (
        UniqueConstraint("exam_id", "student_id", name="uq_exam_attempts_exam_student"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    exam_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exams.id"), nullable=False, index=True
    )
    student_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False, index=True
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=AttemptStatus.IN_PROGRESS.value
    )
    re_entry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    lapsed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    regraded: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reentry_failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reentry_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Seconds spent away; these extend the student's own deadline.
    paused_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Answer(Base):
    __tablename__ = "answers"
    __table_args__ = (
        UniqueConstraint("attempt_id", "question_id", name="uq_answers_attempt_question"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    attempt_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exam_attempts.id"), nullable=False, index=True
    )
    question_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("questions.id"), nullable=False, index=True
    )
    selected_option: Mapped[int | None] = mapped_column(Integer)
    first_answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    time_on_task_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class AnswerMutation(Base):
    __tablename__ = "answer_mutations"
    __table_args__ = (
        UniqueConstraint("attempt_id", "mutation_id", name="uq_answer_mutations_attempt_mutation"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    attempt_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exam_attempts.id"), nullable=False, index=True
    )
    mutation_id: Mapped[str] = mapped_column(String(128), nullable=False)
    response: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class AwayEvent(Base):
    __tablename__ = "away_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    attempt_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exam_attempts.id"), nullable=False, index=True
    )
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    actor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False, index=True
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    metadata_: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSON, nullable=False, default=dict
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    def __init__(self, **kwargs: Any) -> None:
        # "metadata" is reserved by SQLAlchemy's declarative base, so the mapped
        # attribute is metadata_ while the column and the domain name stay metadata.
        if "metadata" in kwargs:
            kwargs["metadata_"] = kwargs.pop("metadata")
        super().__init__(**kwargs)


class Dispute(Base):
    __tablename__ = "disputes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    attempt_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exam_attempts.id"), nullable=False, index=True
    )
    question_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("questions.id"))
    student_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="open")
    thread: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)


class VerificationDoc(Base):
    __tablename__ = "verification_docs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    student_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False, index=True
    )
    token: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class PlatformState(Base):
    __tablename__ = "platform_state"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    code_hash: Mapped[str | None] = mapped_column(String(255))
    locked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
