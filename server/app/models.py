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


class VideoCheckRequest(BaseModel):
    video_id: str = Field(min_length=11, max_length=11)
    is_short: bool = False
    description: str | None = Field(default=None, max_length=500)

    @field_validator("video_id")
    @classmethod
    def video_id_format(cls, value: str) -> str:
        import re

        if not re.fullmatch(r"[A-Za-z0-9_-]{11}", value):
            raise ValueError("invalid YouTube video id")
        return value


class SearchCheckRequest(BaseModel):
    query: str = Field(min_length=1, max_length=200)

    @field_validator("query")
    @classmethod
    def query_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("query is required")
        return value


class BatchItem(BaseModel):
    video_id: str = Field(min_length=11, max_length=11)
    title: str = Field(min_length=1, max_length=200)
    channel: str = Field(default="", max_length=100)
    is_short: bool = False

    @field_validator("video_id")
    @classmethod
    def video_id_format(cls, value: str) -> str:
        import re

        if not re.fullmatch(r"[A-Za-z0-9_-]{11}", value):
            raise ValueError("invalid YouTube video id")
        return value


class BatchCheckRequest(BaseModel):
    items: list[BatchItem] = Field(max_length=20)

