"""
Security Module - Anti-Attack Measures
======================================
Module chứa các biện pháp bảo mật chống tấn công:
- Rate limiting
- hCaptcha integration
- Session & JWT token management
- Input validation
- Audit logging
"""

import logging
import re
from datetime import datetime, timedelta, timezone
from enum import Enum
from functools import wraps
from typing import Any, Dict, List, Optional

from bson import ObjectId
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings
from app.database import get_database

logger = logging.getLogger(__name__)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")
security = HTTPBearer()


class SecurityLevel(str, Enum):
    """Mức độ bảo mật."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class AttackType(str, Enum):
    """Các loại tấn công."""

    BRUTE_FORCE = "brute_force"
    SQL_INJECTION = "sql_injection"
    XSS = "xss"
    CSRF = "csrf"
    RATE_LIMIT = "rate_limit"
    INVALID_TOKEN = "invalid_token"
    SUSPICIOUS_ACTIVITY = "suspicious_activity"


class SecurityService:
    """Service quản lý bảo mật."""

    def __init__(self):
        self.db = get_database()
        self.rate_limit_window = settings.RATE_LIMIT_WINDOW
        self.max_requests_per_window = {
            "login": max(settings.MAX_LOGIN_ATTEMPTS * 4, 20),
            "register": 10,
            "password_reset": 10,
            "otp": 15,
            "upload": 60,
            "api": settings.RATE_LIMIT_MAX_REQUESTS,
        }
        self.block_duration = 1800  # 30 minutes
        self.suspicious_patterns = [
            r"(\b(union|select|insert|update|delete|drop|create|alter)\b)",
            r"(\b(script|javascript|onload|onerror)\b)",
            r"(\b(admin|root|test|guest)\b)",
            r"(\b(password|passwd|pwd)\b)",
        ]

    def hash_password(self, password: str) -> str:
        """Hash password với Argon2."""
        return pwd_context.hash(password)

    def verify_password(self, plain_password: str, hashed_password: str) -> bool:
        """Xác thực password."""
        return pwd_context.verify(plain_password, hashed_password)

    def create_access_token(
        self, data: dict, expires_delta: Optional[timedelta] = None
    ) -> str:
        """Tạo JWT access token."""
        to_encode = data.copy()
        expire = _utc_now() + (
            expires_delta
            if expires_delta
            else timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        )
        to_encode.setdefault("type", "access")
        to_encode.update({"exp": expire})
        return jwt.encode(
            to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM
        )

    def create_refresh_token(self, data: dict) -> str:
        """Tạo JWT refresh token."""
        to_encode = data.copy()
        expire = _utc_now() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
        to_encode.update({"exp": expire, "type": "refresh"})
        return jwt.encode(
            to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM
        )

    def create_password_reset_token(
        self, user_id: str, email: str, expires_minutes: int = 10
    ) -> str:
        """Tạo JWT token ngắn hạn chỉ dùng cho bước đặt lại mật khẩu sau khi đã xác thực OTP."""
        expire = _utc_now() + timedelta(minutes=expires_minutes)
        payload = {
            "sub": user_id,
            "email": email,
            "type": "password_reset",
            "exp": expire,
        }
        return jwt.encode(
            payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM
        )

    def verify_token(
        self, token: str, expected_type: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """Xác thực JWT token và kiểm tra loại token nếu được chỉ định."""
        try:
            payload = jwt.decode(
                token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
            )
            if expected_type is not None and payload.get("type") != expected_type:
                return None
            return payload
        except JWTError:
            return None

    def check_account_lockout(self, identifier: str) -> bool:
        """Kiểm tra tài khoản/IP có đang bị tạm khóa do đăng nhập sai liên tiếp không."""
        try:
            lock_doc = self.db.security_blocks.find_one(
                {
                    "identifier": identifier,
                    "action": "login_lockout",
                    "blocked_until": {"$gt": _utc_now()},
                }
            )
            return lock_doc is not None
        except Exception as e:
            logger.error(f"Error checking account lockout: {e}")
            return False

    def record_failed_login(
        self, user_id: str, ip_address: Optional[str] = None
    ) -> bool:
        """Ghi nhận đăng nhập thất bại và khóa tạm thời nếu vượt ngưỡng MAX_LOGIN_ATTEMPTS."""
        self.log_security_event(
            event_type="failed_login",
            user_id=user_id,
            ip_address=ip_address,
            details={"reason": "invalid_password"},
            severity=SecurityLevel.MEDIUM,
        )
        try:
            window_start = _utc_now() - timedelta(
                seconds=settings.ACCOUNT_LOCKOUT_DURATION
            )
            recent_failures = self.db.security_logs.count_documents(
                {
                    "user_id": user_id,
                    "event_type": "failed_login",
                    "timestamp": {"$gte": window_start},
                }
            )
            if recent_failures >= settings.MAX_LOGIN_ATTEMPTS:
                block_until = _utc_now() + timedelta(
                    seconds=settings.ACCOUNT_LOCKOUT_DURATION
                )
                self.db.security_blocks.insert_one(
                    {
                        "identifier": user_id,
                        "action": "login_lockout",
                        "blocked_at": _utc_now(),
                        "blocked_until": block_until,
                        "reason": "too_many_failed_logins",
                    }
                )
                return True
        except Exception as e:
            logger.error(f"Error recording failed login lockout: {e}")
        return False

    def clear_failed_logins(self, user_id: str) -> None:
        """Xóa trạng thái khóa đăng nhập sau khi đăng nhập thành công."""
        try:
            self.db.security_blocks.delete_many(
                {"identifier": user_id, "action": "login_lockout"}
            )
        except Exception as e:
            logger.error(f"Error clearing failed login blocks: {e}")

    def check_rate_limit(self, identifier: str, action: str) -> bool:
        """Kiểm tra rate limit."""
        if not settings.RATE_LIMIT_ENABLED:
            return True
        try:
            now = _utc_now()
            window_start = now - timedelta(seconds=self.rate_limit_window)
            max_requests = self.max_requests_per_window.get(action, 100)

            block_doc = self.db.security_blocks.find_one(
                {
                    "identifier": identifier,
                    "action": action,
                    "blocked_until": {"$gt": now},
                }
            )
            if block_doc:
                logger.warning(f"Rate limit blocked: {identifier} for {action}")
                return False

            count = self.db.rate_limits.count_documents(
                {
                    "identifier": identifier,
                    "action": action,
                    "timestamp": {"$gte": window_start},
                }
            )

            if count >= max_requests:
                self._block_user(identifier, action)
                return False

            self.db.rate_limits.insert_one(
                {
                    "identifier": identifier,
                    "action": action,
                    "timestamp": now,
                    "ip_address": identifier if self._is_ip(identifier) else None,
                }
            )
            return True
        except Exception as e:
            logger.error(f"Error checking rate limit: {e}")
            return True

    def _block_user(self, identifier: str, action: str):
        """Block user do vi phạm rate limit."""
        try:
            now = _utc_now()
            block_until = now + timedelta(seconds=self.block_duration)
            self.db.security_blocks.insert_one(
                {
                    "identifier": identifier,
                    "action": action,
                    "blocked_at": now,
                    "blocked_until": block_until,
                    "reason": "rate_limit_exceeded",
                }
            )
            logger.warning(f"User blocked: {identifier} for {action} until {block_until}")
        except Exception as e:
            logger.error(f"Error blocking user: {e}")

    def _is_ip(self, identifier: str) -> bool:
        """Kiểm tra identifier có phải IP address không."""
        ip_pattern = (
            r"^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}"
            r"(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$"
        )
        return bool(re.match(ip_pattern, identifier))

    def validate_input(
        self, data: str, security_level: SecurityLevel = SecurityLevel.MEDIUM
    ) -> bool:
        """Validate input để chống injection và XSS."""
        try:
            if len(data) > 10000:
                return False

            data_lower = data.lower()
            for pattern in self.suspicious_patterns:
                if re.search(pattern, data_lower):
                    self._log_suspicious_activity(
                        "input_validation", f"Pattern matched: {pattern}"
                    )
                    return False

            if security_level in [SecurityLevel.HIGH, SecurityLevel.CRITICAL]:
                dangerous_chars = ["<", ">", '"', "'", "&", ";", "(", ")", "{", "}"]
                if any(char in data for char in dangerous_chars):
                    return False

            return True
        except Exception as e:
            logger.error(f"Error validating input: {e}")
            return False

    def log_security_event(
        self,
        event_type: str,
        user_id: Optional[str] = None,
        ip_address: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
        severity: SecurityLevel = SecurityLevel.MEDIUM,
    ):
        """Log security event."""
        try:
            sev_value = (
                severity.value if isinstance(severity, SecurityLevel) else str(severity)
            )
            event = {
                "event_type": event_type,
                "user_id": user_id,
                "ip_address": ip_address,
                "timestamp": _utc_now(),
                "severity": sev_value,
                "details": details or {},
                "user_agent": details.get("user_agent") if details else None,
            }
            self.db.security_logs.insert_one(event)

            if severity == SecurityLevel.CRITICAL:
                self._send_security_alert(event)
        except Exception as e:
            logger.error(f"Error logging security event: {e}")

    def _log_suspicious_activity(self, activity_type: str, details: str):
        self.log_security_event(
            event_type="suspicious_activity",
            details={"activity_type": activity_type, "details": details},
            severity=SecurityLevel.HIGH,
        )

    def _send_security_alert(self, event: Dict[str, Any]):
        logger.critical(f"SECURITY ALERT: {event}")

    def get_security_stats(self, user_id: Optional[str] = None) -> Dict[str, Any]:
        """Lấy thống kê bảo mật."""
        try:
            stats: Dict[str, Any] = {}
            if user_id:
                stats["rate_limit_violations"] = (
                    self.db.security_blocks.count_documents({"identifier": user_id})
                )

            recent_events = list(
                self.db.security_logs.find(
                    {"user_id": user_id} if user_id else {}, {"_id": 0}
                )
                .sort("timestamp", -1)
                .limit(10)
            )
            stats["recent_events"] = recent_events
            return stats
        except Exception as e:
            logger.error(f"Error getting security stats: {e}")
            return {}

    def cleanup_old_logs(self):
        """Dọn dẹp logs cũ hơn 30 ngày."""
        try:
            cutoff_time = _utc_now() - timedelta(days=30)
            result = self.db.security_logs.delete_many(
                {"timestamp": {"$lt": cutoff_time}}
            )
            if result.deleted_count > 0:
                logger.info(f"Cleaned up {result.deleted_count} old security logs")
        except Exception as e:
            logger.error(f"Error cleaning up old logs: {e}")

    def get_recent_security_events(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Lấy các sự kiện bảo mật gần đây."""
        try:
            return list(
                self.db.security_logs.find({}, {"_id": 0})
                .sort("timestamp", -1)
                .limit(limit)
            )
        except Exception as e:
            logger.error(f"Error getting recent security events: {e}")
            return []

    def get_blocked_ips(self) -> List[Dict[str, Any]]:
        """Lấy danh sách IP bị block."""
        try:
            blocked_ips = list(
                self.db.security_blocks.find(
                    {"blocked_until": {"$gt": _utc_now()}}
                ).sort("blocked_at", -1)
            )
            for ip in blocked_ips:
                ip["_id"] = str(ip["_id"])
            return blocked_ips
        except Exception as e:
            logger.error(f"Error getting blocked IPs: {e}")
            return []

    def unblock_ip(self, ip_address: str) -> bool:
        """Unblock IP address."""
        try:
            result = self.db.security_blocks.delete_one({"identifier": ip_address})
            if result.deleted_count > 0:
                logger.info(f"IP {ip_address} unblocked")
                return True
            return False
        except Exception as e:
            logger.error(f"Error unblocking IP: {e}")
            return False

    def analyze_ip_behavior(self, ip_address: str) -> Dict[str, Any]:
        """Phân tích hành vi của IP."""
        try:
            one_day_ago = _utc_now() - timedelta(hours=24)
            events = list(
                self.db.security_logs.find(
                    {"ip_address": ip_address, "timestamp": {"$gte": one_day_ago}}
                ).sort("timestamp", -1)
            )

            event_types = [e["event_type"] for e in events]
            event_count = len(events)

            risk_score = 0
            risk_factors = []

            if event_count > 50:
                risk_score += 30
                risk_factors.append("High request volume")

            if event_types.count("failed_login") > 5:
                risk_score += 25
                risk_factors.append("Multiple login failures")

            if event_types.count("suspicious_activity") > 3:
                risk_score += 20
                risk_factors.append("Multiple suspicious activities")

            if "suspicious_activity" in event_types:
                risk_score += 15
                risk_factors.append("Suspicious activity detected")

            is_blocked = (
                self.db.security_blocks.find_one(
                    {
                        "identifier": ip_address,
                        "blocked_until": {"$gt": _utc_now()},
                    }
                )
                is not None
            )

            return {
                "ip_address": ip_address,
                "total_events_24h": event_count,
                "event_types": list(set(event_types)),
                "risk_score": min(risk_score, 100),
                "risk_factors": risk_factors,
                "is_blocked": is_blocked,
                "last_event": events[0]["timestamp"] if events else None,
            }
        except Exception as e:
            logger.error(f"Error analyzing IP behavior: {e}")
            return {}

    def get_user_recent_activity(
        self, user_id: str, limit: int = 20
    ) -> List[Dict[str, Any]]:
        """Lấy hoạt động gần đây của user."""
        try:
            user_candidates: List[Any] = [user_id]
            if ObjectId.is_valid(user_id):
                user_candidates.append(ObjectId(user_id))

            events_cursor = (
                self.db.security_events.find({"user_id": {"$in": user_candidates}})
                .sort("timestamp", -1)
                .limit(limit)
            )

            recent_activity = []
            for event in events_cursor:
                recent_activity.append(
                    {
                        "timestamp": event.get("timestamp"),
                        "action": event.get("event_type", "Unknown"),
                        "details": event.get("details", {}),
                        "ip_address": event.get("ip_address"),
                    }
                )
            return recent_activity
        except Exception as e:
            logger.error(f"Error getting recent activity for user {user_id}: {e}")
            return []


security_service = SecurityService()


def get_password_hash(password: str) -> str:
    """Helper tương thích ngược cho scripts/setup_db.py."""
    return security_service.hash_password(password)


def _resolve_client_ip(request: Request) -> str:
    """Resolve client IP without trusting attacker-spoofed leftmost X-Forwarded-For."""
    direct_ip = request.client.host if request.client else "unknown"
    is_trusted_proxy = (
        direct_ip in {"127.0.0.1", "::1"}
        or direct_ip.startswith(("10.", "192.168.", "172.16.", "172.17.", "172.18.", "172.19.", "172.2", "172.30.", "172.31."))
    )
    if is_trusted_proxy:
        real_ip = request.headers.get("x-real-ip")
        if real_ip and real_ip.strip():
            return real_ip.strip()
    return direct_ip


def require_rate_limit(action: str):
    """FastAPI dependency enforcing DB-backed rate limits per client IP."""

    async def _dependency(request: Request) -> None:
        if not settings.RATE_LIMIT_ENABLED:
            return
        identifier = _resolve_client_ip(request)
        if not security_service.check_rate_limit(identifier, action):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit exceeded for {action}. Please try again later.",
            )

    return _dependency


def rate_limit(action: str):
    """Decorator áp dụng rate limiting."""

    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            request = next(
                (arg for arg in args if isinstance(arg, Request)),
                kwargs.get("request"),
            )
            if not isinstance(request, Request):
                return await func(*args, **kwargs)

            identifier = request.client.host if request.client else "unknown"
            user_id = getattr(request.state, "user_id", None)
            if user_id:
                identifier = user_id

            if not security_service.check_rate_limit(identifier, action):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Rate limit exceeded for {action}",
                )
            return await func(*args, **kwargs)

        return wrapper

    return decorator


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> Dict[str, Any]:
    """Xác thực Bearer JWT access token (từ chối refresh/password_reset token)."""
    payload = security_service.verify_token(credentials.credentials)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token_type = payload.get("type", "access")
    if token_type != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type: access token required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id: Optional[str] = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Nếu JWT gắn session_id thì xác minh phiên chưa bị thu hồi (logout / đổi mật khẩu)
    session_id = payload.get("session_id")
    if session_id:
        try:
            db = get_database()
            session_doc = db.sessions.find_one({"session_id": session_id})
            if session_doc is not None and session_doc.get("status") != "active":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session has been revoked",
                    headers={"WWW-Authenticate": "Bearer"},
                )
        except HTTPException:
            raise
        except Exception as exc:
            logger.warning(f"Session verification skipped due to DB error: {exc}")

    return payload


async def get_current_active_user(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Get current active user."""
    if not current_user.get("is_active", True):
        raise HTTPException(status_code=400, detail="Inactive user")
    return current_user
