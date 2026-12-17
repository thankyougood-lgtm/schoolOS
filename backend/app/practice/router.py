from typing import Any

from fastapi import APIRouter
from sqlalchemy import select

from app.auth.dependencies import DbDep, StudentUser
from app.errors import AppError
from app.models import Exam, ExamStatus, Question
from app.schemas import PracticeGradeRequest

router = APIRouter(prefix="/practice", tags=["practice"])


async def _get_archived_exam(db: DbDep, exam_id: str) -> Exam:
    exam = await db.get(Exam, exam_id)
    if exam is None:
        raise AppError(404, "not_found", "Exam not found")
    if exam.status != ExamStatus.ARCHIVED.value:
        raise AppError(409, "wrong_state", "Only archived exams are in the practice bank")
    return exam


@router.get("")
async def list_practice_exams(db: DbDep, user: StudentUser) -> list[dict[str, Any]]:
    exams = await db.scalars(
        select(Exam).where(Exam.status == ExamStatus.ARCHIVED.value).order_by(Exam.title)
    )
    return [
        {"id": exam.id, "title": exam.title, "duration_minutes": exam.duration_minutes}
        for exam in exams
    ]


@router.get("/{exam_id}")
async def get_practice_exam(
    exam_id: str,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    exam = await _get_archived_exam(db, exam_id)
    questions = list(
        await db.scalars(
            select(Question).where(Question.exam_id == exam.id).order_by(Question.order)
        )
    )
    return {
        "exam_id": exam.id,
        "title": exam.title,
        "questions": [
            {
                "id": question.id,
                "order": question.order,
                "prompt": question.prompt,
                "options": question.options,
                "points": question.points,
            }
            for question in questions
        ],
    }


@router.post("/{exam_id}/grade")
async def grade_practice(
    exam_id: str,
    body: PracticeGradeRequest,
    db: DbDep,
    user: StudentUser,
) -> dict[str, Any]:
    exam = await _get_archived_exam(db, exam_id)
    questions = list(
        await db.scalars(
            select(Question).where(Question.exam_id == exam.id).order_by(Question.order)
        )
    )
    question_ids = {question.id for question in questions}
    for question_id, selected_value in body.answers.items():
        if question_id not in question_ids:
            raise AppError(400, "validation_error", "Unknown question in answers")
        question = next(q for q in questions if q.id == question_id)
        if selected_value < 0 or selected_value >= len(question.options):
            raise AppError(400, "validation_error", "selected option is out of range")

    results = []
    total_score = 0
    max_score = 0
    for question in questions:
        max_score += question.points
        selected = body.answers.get(question.id)
        is_correct = selected is not None and selected == question.correct_option
        if is_correct:
            total_score += question.points
        results.append(
            {
                "question_id": question.id,
                "selected_option": selected,
                "correct_option": question.correct_option,
                "is_correct": is_correct,
                "points": question.points,
            }
        )
    return {
        "exam_id": exam.id,
        "total_score": total_score,
        "max_score": max_score,
        "results": results,
    }
