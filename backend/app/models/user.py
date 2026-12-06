"""User and OTP models for authentication and profile management."""

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class OTPType(str, Enum):
    """Supported one-time password purposes."""

    REGISTRATION = "registration"
    LOGIN = "login"
    PASSWORD_RESET = "password_reset"
    EMAIL_CHANGE = "email_change"


class UserUpdate(BaseModel):
    """Fields allowed when updating a user profile."""

    model_config = ConfigDict(extra="ignore")

    username: Optional[str] = None
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    twofa_enabled: Optional[bool] = None
    is_active: Optional[bool] = None


class UserInDB(BaseModel):
    """Representation of a persisted user document."""

    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    username: str
    email: EmailStr
    hashed_password: Optional[str] = None
    is_active: bool = True
    is_verified: bool = False
    twofa_enabled: bool = False
    role: str = "user"
    created_at: datetime = Field(default_factory=_utc_now)
    updated_at: datetime = Field(default_factory=_utc_now)
    last_login: Optional[datetime] = None
    settings: Dict[str, Any] = Field(default_factory=dict)
