from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class SessionMode(str, Enum):
    daily = "daily"
    exam = "exam"


class StartSessionRequest(BaseModel):
    goal: str = Field(min_length=1, max_length=200)
    minutes: int = Field(ge=1, le=240)
    mode: SessionMode
    study_min: int = Field(default=0, ge=0, le=240)
    break_min: int = Field(default=0, ge=0, le=240)

    @field_validator("goal")
    @classmethod
    def goal_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("goal is required")
        return value


class EndSessionRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=40)

    @field_validator("reason")
    @classmethod
    def reason_allowed(cls, value: str) -> str:
        value = value.strip()
        allowed = {"Emergency", "Finished early", "Tired", "Other"}
        if value not in allowed:
            raise ValueError("invalid end reason")
        return value


class ExamInput(BaseModel):
    subject: str = Field(min_length=1, max_length=100)
    date: str = Field(min_length=10, max_length=10)


class SettingsRequest(BaseModel):
    courses: list[str] = Field(max_length=50)
    exams: list[ExamInput] = Field(max_length=50)
    measure_mode: bool
    consent: bool

