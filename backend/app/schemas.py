from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models import ExamStatus, Role, UserStatus


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: EmailStr
    full_name: str = ""
    phone: str = ""
    date_of_birth: date | None = None
    grade: str = ""
    guardian_name: str = ""
    guardian_phone: str = ""
    father_name: str = ""
    role: Role
    status: UserStatus
    created_at: datetime


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    # No default: the client must ask the user for a role on purpose.
    role: Role
    full_name: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=32)
    date_of_birth: date | None = None
    grade: str = Field(default="", max_length=32)
    guardian_name: str = Field(default="", max_length=160)
    guardian_phone: str = Field(default="", max_length=32)
    father_name: str = Field(default="", max_length=160)

    @field_validator("date_of_birth")
    @classmethod
    def dob_in_past(cls, value: date | None) -> date | None:
        if value is not None and value >= date.today():
            raise ValueError("date_of_birth must be in the past")
        return value


class AdminUserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=32)
    role: Role


class PasswordResetResponse(BaseModel):
    # Shown once to the admin, then never stored in plain text.
    password: str


class AdminUserCreated(BaseModel):
    user: UserResponse
    # Shown once to the admin, then never stored in plain text.
    password: str


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class CourseCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = ""


class CourseUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None


class CourseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    teacher_id: str
    title: str
    description: str


class QuestionCreate(BaseModel):
    order: int = Field(ge=1)
    prompt: str = Field(min_length=1)
    options: list[str] = Field(min_length=2)
    correct_option: int = Field(ge=0)
    points: int = Field(ge=1, default=1)

    @model_validator(mode="after")
    def validate_correct_option(self) -> "QuestionCreate":
        if self.correct_option >= len(self.options):
            raise ValueError("correct_option is out of range")
        if any(not option for option in self.options):
            raise ValueError("options cannot be empty")
        return self


class QuestionUpdate(BaseModel):
    order: int | None = Field(default=None, ge=1)
    prompt: str | None = Field(default=None, min_length=1)
    options: list[str] | None = Field(default=None, min_length=2)
    correct_option: int | None = Field(default=None, ge=0)
    points: int | None = Field(default=None, ge=1)


class QuestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    exam_id: str
    order: int
    prompt: str
    options: list[str]
    correct_option: int
    points: int


class ExamCreate(BaseModel):
    course_id: str
    title: str = Field(min_length=1, max_length=255)
    duration_minutes: int = Field(ge=1)


class ExamUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    duration_minutes: int | None = Field(default=None, ge=1)


class ExamScheduleRequest(BaseModel):
    scheduled_start: datetime
    scheduled_end: datetime

    @model_validator(mode="after")
    def validate_window(self) -> "ExamScheduleRequest":
        if self.scheduled_end <= self.scheduled_start:
            raise ValueError("scheduled_end must be after scheduled_start")
        return self


class ExamResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    course_id: str
    title: str
    duration_minutes: int
    scheduled_start: datetime | None
    scheduled_end: datetime | None
    status: ExamStatus
    published_at: datetime | None
    time_extension_seconds: int


class ExtensionRequest(BaseModel):
    seconds: int = Field(gt=0)
    reason: str = Field(min_length=1)


class ReentryCodeRequest(BaseModel):
    code: str | None = Field(default=None, min_length=4, max_length=64)


class AttemptStartRequest(BaseModel):
    exam_code: str = Field(min_length=1)


class AnswerMutationRequest(BaseModel):
    selected_option: int | None = Field(default=None, ge=0)
    flagged: bool | None = None
    mutation_id: str = Field(min_length=1, max_length=128)


class AwayEventRequest(BaseModel):
    type: str = Field(min_length=1, max_length=32)


class ReentryRequest(BaseModel):
    code: str = Field(min_length=1)


class DisputeCreate(BaseModel):
    attempt_id: str
    question_id: str | None = None
    body: str = Field(min_length=1)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("body cannot be blank")
        return value


class DisputeMessageRequest(BaseModel):
    body: str = Field(min_length=1)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("body cannot be blank")
        return value


class PracticeGradeRequest(BaseModel):
    answers: dict[str, int]


class PlatformCodeRequest(BaseModel):
    code: str | None = Field(default=None, min_length=4, max_length=64)


class PlatformUnlockRequest(BaseModel):
    code: str = Field(min_length=1)
