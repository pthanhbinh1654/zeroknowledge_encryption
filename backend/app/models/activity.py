"""Models for user activity tracking."""

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field

ACTIVITY_COLLECTION = "activity_logs"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class ActivityType(str, Enum):
    """Supported user activity types."""

    ENCRYPTION = "encryption"
    DECRYPTION = "decryption"
    DIGITAL_SIGNATURE = "digital_signature"
    SIGNATURE_VERIFICATION = "signature_verification"
    KEY_GENERATION = "key_generation"
    FILE_UPLOAD = "file_upload"
    FILE_DOWNLOAD = "file_download"
    FILE_DELETE = "file_delete"
    LOGIN = "login"
    LOGOUT = "logout"


class ActivityStatus(str, Enum):
    """Execution status of an activity."""

    SUCCESS = "success"
    FAILED = "failed"
    IN_PROGRESS = "in_progress"


class ActivityCreateRequest(BaseModel):
    """Payload for recording a new user activity."""

    activity_type: ActivityType
    description: str
    status: ActivityStatus = ActivityStatus.SUCCESS
    details: Optional[Dict[str, Any]] = None
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    algorithm: Optional[str] = None
    encryption_mode: Optional[str] = None
    error_message: Optional[str] = None
    error_code: Optional[str] = None


class UserActivity(BaseModel):
    """Persisted user activity entry."""

    model_config = ConfigDict(extra="allow")

    user_id: str
    activity_type: ActivityType
    status: ActivityStatus = ActivityStatus.SUCCESS
    description: str
    details: Optional[Dict[str, Any]] = None
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    algorithm: Optional[str] = None
    encryption_mode: Optional[str] = None
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    error_message: Optional[str] = None
    error_code: Optional[str] = None
    timestamp: datetime = Field(default_factory=_utc_now)


class ActivityListResponse(BaseModel):
    """Paginated user activity list."""

    activities: List[UserActivity] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    limit: int = 20
    total_pages: int = 0


class ActivityStatsResponse(BaseModel):
    """Aggregated activity statistics."""

    total_activities: int = 0
    activities_today: int = 0
    activities_this_week: int = 0
    activities_this_month: int = 0
    by_type: Dict[str, int] = Field(default_factory=dict)
    by_status: Dict[str, int] = Field(default_factory=dict)
    by_algorithm: Dict[str, int] = Field(default_factory=dict)
    recent_activities: List[UserActivity] = Field(default_factory=list)
