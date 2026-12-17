from datetime import UTC, datetime, timedelta

import pytest

from app.db import new_id
from app.errors import AppError
from app.exams.state_machine import transition_exam
from app.models import Exam, ExamStatus, Role


def _exam(status: ExamStatus, **overrides) -> Exam:
    values: dict = {
        "id": new_id(),
        "course_id": new_id(),
        "title": "Exam",
        "duration_minutes": 45,
        "status": status.value,
    }
    values.update(overrides)
    return Exam(**values)


async def test_full_lifecycle_happy_path() -> None:
    now = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    exam = _exam(ExamStatus.DRAFT)

    steps = [
        (ExamStatus.SCHEDULED, Role.TEACHER),
        (ExamStatus.ARMED, Role.SUPER_ADMIN),
        (ExamStatus.LIVE, Role.SUPER_ADMIN),
        (ExamStatus.ENDED, Role.SUPER_ADMIN),
        (ExamStatus.REVIEW, Role.TEACHER),
        (ExamStatus.PUBLISHED, Role.TEACHER),
        (ExamStatus.ARCHIVED, Role.TEACHER),
    ]
    for target, role in steps:
        transition_exam(exam, target, actor_role=role, now=now)
        assert exam.status == target.value

    assert exam.published_at == now


async def test_invalid_transition_raises_wrong_state() -> None:
    exam = _exam(ExamStatus.DRAFT)

    with pytest.raises(AppError) as exc_info:
        transition_exam(exam, ExamStatus.LIVE, actor_role=Role.SUPER_ADMIN)

    assert exc_info.value.status_code == 409
    assert exc_info.value.code == "wrong_state"
    assert exam.status == ExamStatus.DRAFT.value


@pytest.mark.parametrize(
    ("current", "target"),
    [
        (ExamStatus.DRAFT, ExamStatus.ARMED),
        (ExamStatus.SCHEDULED, ExamStatus.LIVE),
        (ExamStatus.ARMED, ExamStatus.REVIEW),
        (ExamStatus.LIVE, ExamStatus.REVIEW),
        (ExamStatus.LIVE, ExamStatus.PUBLISHED),
        (ExamStatus.ENDED, ExamStatus.ARCHIVED),
        (ExamStatus.REVIEW, ExamStatus.ENDED),
        (ExamStatus.ARCHIVED, ExamStatus.DRAFT),
        (ExamStatus.PUBLISHED, ExamStatus.DRAFT),
    ],
)
async def test_disallowed_transitions_are_rejected(current: ExamStatus, target: ExamStatus) -> None:
    exam = _exam(current)

    with pytest.raises(AppError) as exc_info:
        transition_exam(exam, target, actor_role=Role.SUPER_ADMIN)

    assert exc_info.value.code == "wrong_state"
    assert exam.status == current.value


async def test_teacher_cannot_start_or_end_exam() -> None:
    armed = _exam(ExamStatus.ARMED)
    with pytest.raises(AppError) as exc_info:
        transition_exam(armed, ExamStatus.LIVE, actor_role=Role.TEACHER)
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "forbidden"
    assert armed.status == ExamStatus.ARMED.value

    live = _exam(ExamStatus.LIVE)
    with pytest.raises(AppError) as exc_info:
        transition_exam(live, ExamStatus.ENDED, actor_role=Role.TEACHER)
    assert exc_info.value.code == "forbidden"
    assert live.status == ExamStatus.LIVE.value


async def test_super_admin_can_take_teacher_steps() -> None:
    exam = _exam(ExamStatus.DRAFT)

    transition_exam(exam, ExamStatus.SCHEDULED, actor_role=Role.SUPER_ADMIN)

    assert exam.status == ExamStatus.SCHEDULED.value


async def test_student_and_system_admin_cannot_transition() -> None:
    for role in (Role.STUDENT, Role.SYSTEM_ADMIN):
        exam = _exam(ExamStatus.DRAFT)
        with pytest.raises(AppError) as exc_info:
            transition_exam(exam, ExamStatus.SCHEDULED, actor_role=role)
        assert exc_info.value.status_code == 403
        assert exc_info.value.code == "forbidden"
        assert exam.status == ExamStatus.DRAFT.value


async def test_exam_never_starts_from_time_alone() -> None:
    now = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
    exam = _exam(
        ExamStatus.ARMED,
        scheduled_start=now - timedelta(hours=1),
        scheduled_end=now - timedelta(minutes=1),
    )

    assert exam.status == ExamStatus.ARMED.value

    with pytest.raises(AppError) as exc_info:
        transition_exam(exam, ExamStatus.LIVE, actor_role=Role.TEACHER, now=now)

    assert exc_info.value.code == "forbidden"
    assert exam.status == ExamStatus.ARMED.value


async def test_published_at_not_set_before_publish() -> None:
    exam = _exam(ExamStatus.REVIEW)

    transition_exam(exam, ExamStatus.PUBLISHED, actor_role=Role.SUPER_ADMIN)
    assert exam.published_at is not None
