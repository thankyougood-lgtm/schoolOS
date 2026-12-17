from datetime import datetime

from app.db import utcnow
from app.errors import AppError
from app.models import Exam, ExamStatus, Role

# The lifecycle is a fixed chain. Only the edges below are legal, and each edge
# lists the roles that may perform it. No edge is time-triggered: an exam moves
# only when an actor explicitly calls transition_exam.
TRANSITIONS: dict[tuple[ExamStatus, ExamStatus], frozenset[Role]] = {
    (ExamStatus.DRAFT, ExamStatus.SCHEDULED): frozenset({Role.TEACHER, Role.SUPER_ADMIN}),
    (ExamStatus.SCHEDULED, ExamStatus.ARMED): frozenset({Role.SUPER_ADMIN}),
    (ExamStatus.ARMED, ExamStatus.LIVE): frozenset({Role.SUPER_ADMIN}),
    (ExamStatus.LIVE, ExamStatus.ENDED): frozenset({Role.SUPER_ADMIN}),
    (ExamStatus.ENDED, ExamStatus.REVIEW): frozenset({Role.TEACHER, Role.SUPER_ADMIN}),
    (ExamStatus.REVIEW, ExamStatus.PUBLISHED): frozenset({Role.TEACHER, Role.SUPER_ADMIN}),
    (ExamStatus.PUBLISHED, ExamStatus.ARCHIVED): frozenset({Role.TEACHER, Role.SUPER_ADMIN}),
}


def can_transition(current: ExamStatus, target: ExamStatus) -> bool:
    return (current, target) in TRANSITIONS


def transition_exam(
    exam: Exam,
    target: ExamStatus,
    *,
    actor_role: Role,
    now: datetime | None = None,
) -> Exam:
    current = ExamStatus(exam.status)
    allowed_roles = TRANSITIONS.get((current, target))
    if allowed_roles is None:
        raise AppError(
            409,
            "wrong_state",
            f"Cannot move exam from {current.value} to {target.value}",
        )
    if actor_role not in allowed_roles:
        raise AppError(403, "forbidden", f"Role {actor_role.value} cannot move exam to {target}")

    exam.status = target.value
    if target is ExamStatus.PUBLISHED:
        exam.published_at = now or utcnow()
    return exam
