from fastapi import APIRouter
from sqlalchemy import select

from app.audit import record_audit
from app.auth.dependencies import DbDep, TeacherOrSuperUser
from app.exams.access import get_course_for_actor
from app.models import Course, Exam, ExamAttempt, Role, User
from app.schemas import CourseCreate, CourseResponse, CourseUpdate

router = APIRouter(prefix="/courses", tags=["courses"])


@router.post("", response_model=CourseResponse, status_code=201)
async def create_course(
    body: CourseCreate,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> Course:
    course = Course(teacher_id=user.id, title=body.title, description=body.description)
    db.add(course)
    await db.flush()
    if user.role == Role.SUPER_ADMIN.value:
        record_audit(
            db,
            actor_id=user.id,
            action="course.created",
            target_type="course",
            target_id=course.id,
            metadata={"course_id": course.id},
        )
    await db.commit()
    await db.refresh(course)
    return course


@router.get("", response_model=list[CourseResponse])
async def list_courses(db: DbDep, user: TeacherOrSuperUser) -> list[Course]:
    query = select(Course).order_by(Course.title)
    if user.role == Role.TEACHER.value:
        query = query.where(Course.teacher_id == user.id)
    return list(await db.scalars(query))


@router.get("/{course_id}", response_model=CourseResponse)
async def get_course(course_id: str, db: DbDep, user: TeacherOrSuperUser) -> Course:
    return await get_course_for_actor(db, user, course_id)


@router.patch("/{course_id}", response_model=CourseResponse)
async def update_course(
    course_id: str,
    body: CourseUpdate,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> Course:
    course = await get_course_for_actor(db, user, course_id)
    if body.title is not None:
        course.title = body.title
    if body.description is not None:
        course.description = body.description
    if user.role == Role.SUPER_ADMIN.value:
        record_audit(
            db,
            actor_id=user.id,
            action="course.updated",
            target_type="course",
            target_id=course.id,
            metadata={"course_id": course.id},
        )
    await db.commit()
    await db.refresh(course)
    return course


@router.get("/{course_id}/students")
async def list_course_students(
    course_id: str,
    db: DbDep,
    user: TeacherOrSuperUser,
) -> list[dict[str, str]]:
    course = await get_course_for_actor(db, user, course_id)
    rows = await db.execute(
        select(User)
        .join(ExamAttempt, ExamAttempt.student_id == User.id)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(Exam.course_id == course.id)
        .distinct()
        .order_by(User.email)
    )
    return [
        {"id": student.id, "email": student.email, "status": student.status}
        for student in rows.scalars()
    ]
