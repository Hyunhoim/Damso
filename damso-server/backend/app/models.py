import uuid
from datetime import UTC, datetime, time
from typing import Literal

from pydantic import EmailStr
from sqlalchemy import CheckConstraint, String
from sqlmodel import Field, Relationship, SQLModel

from app.summary_styles import SummaryStyle


def get_datetime_utc() -> datetime:
    return datetime.now(UTC)


# Shared properties
class UserFields(SQLModel):
    password_enabled: bool = True
    is_active: bool = True
    is_superuser: bool = False
    full_name: str | None = Field(default=None, max_length=255)
    role: Literal["parent", "child"] = Field(default="parent", sa_type=String(16))
    text_scale: float = Field(default=1.0, ge=1.0, le=1.5)
    reminder_time: time = Field(default=time(19, 0))
    notifications_enabled: bool = True
    summary_style: SummaryStyle = Field(default="auto", sa_type=String(24))


class UserBase(UserFields):
    email: EmailStr | None = Field(
        default=None, unique=True, index=True, max_length=255
    )


# Email/password registration requires a real email; social profiles may omit it.
class UserCreate(UserFields):
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)


class UserRegister(SQLModel):
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=255)
    role: Literal["parent", "child"] = "parent"


# Properties to receive via API on update, all are optional
class UserUpdate(SQLModel):
    email: EmailStr | None = Field(default=None, max_length=255)
    is_active: bool | None = None
    is_superuser: bool | None = None
    full_name: str | None = Field(default=None, max_length=255)
    password: str | None = Field(default=None, min_length=8, max_length=128)


class UserUpdateMe(SQLModel):
    full_name: str | None = Field(default=None, max_length=255)
    email: EmailStr | None = Field(default=None, max_length=255)


class UpdatePassword(SQLModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


# Database model, database table inferred from class name
class User(UserBase, table=True):
    __table_args__ = (
        CheckConstraint("role IN ('parent', 'child')", name="ck_user_role"),
        CheckConstraint(
            "summary_style IN ('auto', 'diary')",
            name="ck_user_summary_style",
        ),
    )
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    hashed_password: str
    token_version: int = 0
    created_at: datetime | None = Field(default_factory=get_datetime_utc)
    items: list[Item] = Relationship(back_populates="owner", cascade_delete=True)


# Properties to return via API, id is always required
class UserPublic(UserBase):
    id: uuid.UUID
    created_at: datetime | None = None


class UsersPublic(SQLModel):
    data: list[UserPublic]
    count: int


# Shared properties
class ItemBase(SQLModel):
    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=255)


# Properties to receive on item creation
class ItemCreate(ItemBase):
    pass


# Properties to receive on item update
class ItemUpdate(SQLModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=255)


# Database model, database table inferred from class name
class Item(ItemBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: datetime | None = Field(default_factory=get_datetime_utc)
    owner_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE"
    )
    owner: User | None = Relationship(back_populates="items")


# Properties to return via API, id is always required
class ItemPublic(ItemBase):
    id: uuid.UUID
    owner_id: uuid.UUID
    created_at: datetime | None = None


class ItemsPublic(SQLModel):
    data: list[ItemPublic]
    count: int


# Generic message
class Message(SQLModel):
    message: str


# JSON payload containing access token
class Token(SQLModel):
    access_token: str
    token_type: str = "bearer"
    refresh_token: str | None = None
    expires_in: int | None = None


# Contents of JWT token
class TokenPayload(SQLModel):
    sub: str | None = None
    sid: str | None = None
    v: int = 0


class NewPassword(SQLModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)
