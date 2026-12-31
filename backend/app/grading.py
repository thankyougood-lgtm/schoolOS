from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Answer, AttemptStatus, ExamAttempt, Question


async def grade_attempt(db: AsyncSession, attempt_id: str) -> int:
    attempt = await db.get(ExamAttempt, attempt_id)
    if attempt is None:
        return 0
    questions = {
        question.id: question
        for question in await db.scalars(
            select(Question).where(Question.exam_id == attempt.exam_id)
        )
    }
    answers = await db.scalars(select(Answer).where(Answer.attempt_id == attempt_id))
    score = 0
    for answer in answers:
        question = questions.get(answer.question_id)
        if question is None:
            continue
        if answer.selected_option is not None and answer.selected_option == question.correct_option:
            score += question.points
    return score


async def grade_exam_questions(db: AsyncSession, exam_id: str) -> dict[str, int]:
    questions = list(await db.scalars(select(Question).where(Question.exam_id == exam_id)))
    question_ids = {question.id for question in questions}
    correct = {question.id: question.correct_option for question in questions}
    points = {question.id: question.points for question in questions}
    attempts = list(
        await db.scalars(
            select(ExamAttempt).where(
                ExamAttempt.exam_id == exam_id,
                ExamAttempt.status != AttemptStatus.INVALIDATED.value,
            )
        )
    )
    attempts_by_id = {attempt.id: attempt for attempt in attempts}
    scores = {attempt.id: 0 for attempt in attempts}
    if scores:
        answers = list(await db.scalars(select(Answer).where(Answer.attempt_id.in_(scores.keys()))))
        for answer in answers:
            if answer.question_id not in question_ids:
                continue
            if (
                answer.selected_option is not None
                and answer.selected_option == correct[answer.question_id]
            ):
                scores[answer.attempt_id] += points[answer.question_id]
    for attempt_id, score in scores.items():
        attempts_by_id[attempt_id].score = score
    return scores
