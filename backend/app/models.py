"""Pydantic request models. Responses are plain dicts (MongoDB _id always stripped)."""
from typing import Optional, Literal
from pydantic import BaseModel, Field, EmailStr


class SignUpIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class SignInIn(BaseModel):
    email: EmailStr
    password: str


class CreateConversationIn(BaseModel):
    language: Literal["hi-IN", "gu-IN"]
    voice_id: str
    title: Optional[str] = None


class TextMessageIn(BaseModel):
    user_text: str = Field(min_length=1, max_length=2000)
    client_timestamp: Optional[str] = None


class ConsentIn(BaseModel):
    policy_version: str
    accepted: bool


class ReportIssueIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    conversation_id: Optional[str] = None
