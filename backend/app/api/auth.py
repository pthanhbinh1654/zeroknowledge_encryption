"""
Authentication API - Enhanced Security
=====================================
API endpoints cho authentication với OTP, account lockout, rate limiting, và session management.
"""

import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr

from app.core.config import settings
from app.core.security import get_current_user, require_rate_limit, security_service
from app.models.user import UserUpdate
from app.services.captcha_service import captcha_service
from app.services.email_service import email_service
from app.services.otp_service import otp_service
from app.services.session_service import session_service
from app.services.user_service import user_service

logger = logging.getLogger(__name__)
router = APIRouter()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _validate_password_policy(password: str) -> None:
    if not password or len(password) < settings.PASSWORD_MIN_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Mật khẩu phải có ít nhất {settings.PASSWORD_MIN_LENGTH} ký tự",
        )


class UserRegister(BaseModel):
    username: str
    email: EmailStr
    password: str
    require_otp: bool = True
    captcha_token: Optional[str] = None


class UserLogin(BaseModel):
    email: str
    password: str
    otp_code: Optional[str] = None
    require_otp: bool = False
    captcha_token: Optional[str] = None


class OTPRequest(BaseModel):
    email: EmailStr
    purpose: str = "password_reset"


class OTPVerify(BaseModel):
    email: EmailStr
    otp_code: str
    purpose: str


class PasswordReset(BaseModel):
    email: EmailStr
    new_password: str
    reset_token: Optional[str] = None
    otp_code: Optional[str] = None
    otp: Optional[str] = None


class RefreshToken(BaseModel):
    refresh_token: str


class LogoutRequest(BaseModel):
    session_id: Optional[str] = None
    logout_all: bool = False


def _dev_otp_if_unconfigured(otp_code: Optional[str]) -> Optional[str]:
    """Only expose development OTP in API responses when running in dev WITHOUT real SMTP."""
    if settings.ENVIRONMENT == "development" and not email_service.is_configured():
        return otp_code
    return None


@router.post("/register", dependencies=[Depends(require_rate_limit("register"))])
async def register_user(user_data: UserRegister, request: Request):
    """Đăng ký user mới với OTP verification."""
    try:
        client_ip = _client_ip(request)
        username = user_data.username.strip()
        if len(username) < 3:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tên người dùng phải có ít nhất 3 ký tự",
            )
        _validate_password_policy(user_data.password)

        if captcha_service.is_enabled():
            if not user_data.captcha_token:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Vui lòng hoàn thành xác thực captcha",
                )
            captcha_result = await captcha_service.verify_captcha(
                token=user_data.captcha_token, remote_ip=client_ip
            )
            if not captcha_result["success"]:
                error_message = captcha_service.get_error_message(
                    captcha_result.get("error_codes", [])
                )
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail=error_message
                )

        if user_service.get_user_by_email(user_data.email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email đã được đăng ký",
            )

        # Avoid trapping self-hosted users on /verify-email when SMTP is unconfigured in production
        effective_require_otp = bool(user_data.require_otp)
        if (
            effective_require_otp
            and settings.ENVIRONMENT.lower() == "production"
            and not email_service.is_configured()
        ):
            logger.info(
                "SMTP not configured in production; bypassing email OTP verification for self-hosted registration."
            )
            effective_require_otp = False

        hashed_password = security_service.hash_password(user_data.password)
        user_id = user_service.create_user(
            {
                "username": username,
                "email": str(user_data.email),
                "hashed_password": hashed_password,
                "is_verified": not effective_require_otp,
                "is_active": True,
                "twofa_enabled": False,
            }
        )

        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create user",
            )

        if effective_require_otp:
            otp_code = otp_service.create_otp(
                user_id=user_id,
                purpose="registration",
                email=str(user_data.email),
                username=username,
                ip_address=client_ip,
                user_agent=request.headers.get("user-agent"),
            )
            if not otp_code:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to send OTP",
                )

            return {
                "success": True,
                "message": "User registered successfully. Please verify your email with OTP.",
                "user_id": user_id,
                "email": str(user_data.email),
                "require_otp": True,
                "email_verification_required": True,
                "development_otp": _dev_otp_if_unconfigured(otp_code),
            }

        return {
            "success": True,
            "message": "User registered successfully.",
            "user_id": user_id,
            "email": str(user_data.email),
            "require_otp": False,
            "email_verification_required": False,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Registration error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/verify-email", dependencies=[Depends(require_rate_limit("otp"))])
async def verify_email(otp_data: OTPVerify, request: Request):
    """Xác thực email với OTP."""
    try:
        user = user_service.get_user_by_email(str(otp_data.email))
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
            )

        user_id = str(user["_id"])
        otp_attempts = otp_service.get_otp_attempts(user_id, otp_data.purpose)
        if otp_attempts >= 5:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới.",
            )

        verify_result = otp_service.verify_otp(
            user_id=user_id, otp_code=otp_data.otp_code, purpose=otp_data.purpose
        )
        if not verify_result["valid"]:
            current_attempts = otp_service.get_otp_attempts(user_id, otp_data.purpose)
            if current_attempts >= 5:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới.",
                )
            remaining_attempts = 5 - current_attempts
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"OTP bị sai vui lòng nhập lại. Còn {remaining_attempts} lần thử.",
            )

        user_service.verify_user(user_id)

        client_ip = _client_ip(request)
        session_data = session_service.create_session(
            user_id=user_id,
            ip_address=client_ip,
            user_agent=request.headers.get("user-agent", ""),
        )
        access_token = session_data.get("access_token") or security_service.create_access_token(
            data={"sub": user_id, "email": user["email"]}
        )
        refresh_token = session_data.get("refresh_token") or security_service.create_refresh_token(
            data={"sub": user_id, "email": user["email"]}
        )

        return {
            "success": True,
            "message": "Email verified successfully",
            "access_token": access_token,
            "refresh_token": refresh_token,
            "session_id": session_data.get("session_id", ""),
            "user": {
                "id": user_id,
                "email": user["email"],
                "username": user["username"],
                "is_verified": True,
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Email verification error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/login", dependencies=[Depends(require_rate_limit("login"))])
async def login_user(login_data: UserLogin, request: Request):
    """Đăng nhập với kiểm tra khóa tài khoản tạm thời và xác thực OTP 2FA."""
    try:
        client_ip = _client_ip(request)

        if login_data.captcha_token:
            captcha_result = await captcha_service.verify_captcha(
                token=login_data.captcha_token, remote_ip=client_ip
            )
            if not captcha_result["success"]:
                error_message = captcha_service.get_error_message(
                    captcha_result.get("error_codes", [])
                )
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail=error_message
                )

        user = user_service.get_user_by_email(login_data.email)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sai tài khoản hoặc mật khẩu",
            )

        user_id = str(user["_id"])

        # Kiểm tra khóa tạm thời sau 5 lần đăng nhập thất bại liên tiếp
        if security_service.check_account_lockout(user_id):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Tài khoản đang bị tạm khóa do đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.",
            )

        if not security_service.verify_password(
            login_data.password, user["hashed_password"]
        ):
            locked = security_service.record_failed_login(user_id, ip_address=client_ip)
            if locked:
                try:
                    if email_service.should_send_notification(user, "security"):
                        email_service.send_security_alert(
                            to_email=user["email"],
                            username=user.get("username", ""),
                            alert_type="Account Temporarily Locked",
                            details={"ip": client_ip, "reason": "5 failed login attempts"},
                            timestamp=_utc_now(),
                        )
                except Exception as mail_err:
                    logger.warning(f"Failed to send lockout alert email: {mail_err}")
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Tài khoản đã bị tạm khóa sau 5 lần đăng nhập sai liên tiếp.",
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sai tài khoản hoặc mật khẩu",
            )

        if not user.get("is_verified", False):
            otp_code = otp_service.create_otp(
                user_id=user_id,
                purpose="registration",
                email=user["email"],
                username=user.get("username", ""),
                ip_address=client_ip,
                user_agent=request.headers.get("user-agent"),
            )
            return {
                "success": False,
                "message": "Tài khoản chưa được xác thực. Mã OTP mới đã được gửi đến email của bạn.",
                "require_verification": True,
                "email": user["email"],
                "development_otp": _dev_otp_if_unconfigured(otp_code),
            }

        if not user.get("is_active", True):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account is disabled",
            )

        # Xác thực 2FA OTP khi được bật hoặc yêu cầu
        if login_data.require_otp or user.get("twofa_enabled", False):
            if not login_data.otp_code:
                otp_code = otp_service.create_otp(
                    user_id=user_id,
                    purpose="login",
                    email=login_data.email,
                    username=user["username"],
                    ip_address=client_ip,
                    user_agent=request.headers.get("user-agent"),
                )
                if not otp_code:
                    raise HTTPException(
                        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                        detail="Failed to send OTP",
                    )

                return {
                    "success": False,
                    "message": "OTP required for login",
                    "require_otp": True,
                    "email": user["email"],
                    "development_otp": _dev_otp_if_unconfigured(otp_code),
                }

            otp_verify = otp_service.verify_otp(
                user_id=user_id, otp_code=login_data.otp_code, purpose="login"
            )
            if not otp_verify.get("valid"):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=otp_verify.get("message", "Invalid OTP"),
                )

        security_service.clear_failed_logins(user_id)

        session_data = session_service.create_session(
            user_id=user_id,
            ip_address=client_ip,
            user_agent=request.headers.get("user-agent", ""),
            device_info={
                "ip": client_ip,
                "user_agent": request.headers.get("user-agent", ""),
                "accept_language": request.headers.get("accept-language", ""),
            },
        )

        if not session_data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create session",
            )

        user_service.update_last_login(user_id)

        security_service.log_security_event(
            event_type="successful_login",
            user_id=user_id,
            ip_address=client_ip,
            details={"session_id": session_data["session_id"]},
        )

        try:
            from app.services.email_service import email_service

            if email_service.should_send_notification(user, "login"):
                email_service.send_login_notification(
                    to_email=user["email"],
                    username=user["username"],
                    ip_address=client_ip,
                    user_agent=request.headers.get("user-agent", ""),
                    login_time=_utc_now(),
                )
        except Exception as e:
            logger.warning(f"Failed to send login notification email: {e}")

        return {
            "success": True,
            "message": "Login successful",
            "access_token": session_data["access_token"],
            "refresh_token": session_data["refresh_token"],
            "expires_at": session_data["expires_at"],
            "refresh_expires_at": session_data["refresh_expires_at"],
            "user": {
                "id": user_id,
                "username": user["username"],
                "email": user["email"],
                "is_verified": user.get("is_verified", False),
                "twofa_enabled": user.get("twofa_enabled", False),
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Login error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/refresh")
async def refresh_token(refresh_data: RefreshToken, request: Request):
    """Refresh access token."""
    try:
        session_data = session_service.refresh_session(
            refresh_token=refresh_data.refresh_token,
            ip_address=_client_ip(request),
        )
        if not session_data:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token",
            )
        return {
            "success": True,
            "access_token": session_data["access_token"],
            "expires_at": session_data["expires_at"],
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Token refresh error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/logout")
async def logout_user(
    request: Request,
    logout_data: Optional[LogoutRequest] = Body(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """Đăng xuất."""
    try:
        user_id = current_user["sub"]
        payload = logout_data or LogoutRequest()

        if payload.logout_all:
            revoked_count = session_service.revoke_all_user_sessions(
                user_id=user_id, reason="user_logout_all"
            )
            return {
                "success": True,
                "message": f"Logged out from {revoked_count} sessions",
            }

        session_id = payload.session_id or current_user.get("session_id")
        if session_id:
            session_service.revoke_session(session_id, "user_logout")

        return {"success": True, "message": "Logged out successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Logout error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/request-otp", dependencies=[Depends(require_rate_limit("otp"))])
async def request_otp(otp_request: OTPRequest, request: Request):
    """Yêu cầu gửi OTP."""
    try:
        user = user_service.get_user_by_email(str(otp_request.email))
        if not user:
            return {
                "success": True,
                "message": "If the email exists, an OTP has been sent",
            }

        user_id = str(user["_id"])
        otp_code = otp_service.create_otp(
            user_id=user_id,
            purpose=otp_request.purpose,
            email=str(otp_request.email),
            username=user.get("username", ""),
            ip_address=_client_ip(request),
            user_agent=request.headers.get("user-agent"),
        )
        if otp_code:
            otp_service.reset_otp_attempts(user_id, otp_request.purpose)

        return {
            "success": True,
            "message": "If the email exists, an OTP has been sent",
            "development_otp": _dev_otp_if_unconfigured(otp_code),
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"OTP request error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/request-password-reset", dependencies=[Depends(require_rate_limit("password_reset"))])
@router.post("/request-reset-password", dependencies=[Depends(require_rate_limit("password_reset"))])
async def request_password_reset(otp_request: OTPRequest, request: Request):
    """Yêu cầu reset password."""
    try:
        user = user_service.get_user_by_email(str(otp_request.email))
        if not user:
            # Uniform 200 response prevents account enumeration via password reset
            return {
                "success": True,
                "message": "Nếu email tồn tại trong hệ thống, mã OTP đã được gửi",
                "development_otp": None,
            }

        otp_code = otp_service.create_otp(
            user_id=str(user["_id"]),
            purpose="password_reset",
            email=str(otp_request.email),
            username=user.get("username", ""),
            ip_address=_client_ip(request),
            user_agent=request.headers.get("user-agent"),
        )

        return {
            "success": True,
            "message": "Nếu email tồn tại trong hệ thống, mã OTP đã được gửi",
            "development_otp": _dev_otp_if_unconfigured(otp_code),
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Password reset request error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/verify-password-reset-otp", dependencies=[Depends(require_rate_limit("otp"))])
async def verify_password_reset_otp(otp_data: OTPVerify, request: Request):
    """Verify OTP cho password reset và cấp reset_token ngắn hạn đã ký."""
    try:
        user = user_service.get_user_by_email(str(otp_data.email))
        if not user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired OTP",
            )

        user_id = str(user["_id"])
        verify_result = otp_service.verify_otp(
            user_id=user_id, otp_code=otp_data.otp_code, purpose="password_reset"
        )
        if not verify_result["valid"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=verify_result.get("message", "Invalid OTP"),
            )

        reset_token = security_service.create_password_reset_token(
            user_id=user_id, email=user["email"]
        )

        return {
            "success": True,
            "message": "OTP verified successfully",
            "reset_token": reset_token,
            "user": {
                "id": user_id,
                "email": user["email"],
                "username": user["username"],
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Password reset OTP verification error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/reset-password", dependencies=[Depends(require_rate_limit("password_reset"))])
async def reset_password(reset_data: PasswordReset, request: Request):
    """Reset password (BẮT BUỘC có reset_token hợp lệ hoặc otp_code hợp lệ)."""
    try:
        _validate_password_policy(reset_data.new_password)

        user = user_service.get_user_by_email(str(reset_data.email))
        if not user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired password reset request",
            )

        user_id = str(user["_id"])
        verified = False

        if reset_data.reset_token:
            token_payload = security_service.verify_token(
                reset_data.reset_token, expected_type="password_reset"
            )
            if (
                token_payload
                and token_payload.get("sub") == user_id
                and token_payload.get("email") == user["email"]
            ):
                verified = True

        provided_otp = reset_data.otp_code or reset_data.otp
        if not verified and provided_otp:
            otp_check = otp_service.verify_otp(
                user_id=user_id, otp_code=provided_otp, purpose="password_reset"
            )
            if otp_check.get("valid"):
                verified = True

        if not verified:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Yêu cầu xác thực OTP hoặc reset token hợp lệ trước khi đặt lại mật khẩu",
            )

        hashed_password = security_service.hash_password(reset_data.new_password)
        if not user_service.update_password(user_id, hashed_password):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to update password",
            )

        # Thu hồi toàn bộ session cũ và xóa trạng thái khóa tài khoản
        session_service.revoke_all_user_sessions(
            user_id=user_id, reason="password_changed"
        )
        security_service.clear_failed_logins(user_id)

        security_service.log_security_event(
            event_type="password_reset",
            user_id=user_id,
            ip_address=_client_ip(request),
            details={"method": "email_otp"},
        )

        try:
            from app.services.email_service import email_service

            if email_service.should_send_notification(user, "security"):
                email_service.send_password_change_notification(
                    to_email=user["email"],
                    username=user["username"],
                    change_time=_utc_now(),
                )
        except Exception as e:
            logger.warning(f"Failed to send password changed notification email: {e}")

        return {"success": True, "message": "Password reset successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Password reset error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.get("/me")
async def get_current_user_info(
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """Lấy thông tin user hiện tại."""
    try:
        user = user_service.get_user_by_id(current_user["sub"])
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
            )

        return {
            "success": True,
            "user": {
                "id": str(user["_id"]),
                "username": user["username"],
                "email": user["email"],
                "is_verified": user.get("is_verified", False),
                "twofa_enabled": user.get("twofa_enabled", False),
                "created_at": user.get("created_at"),
                "last_login": user.get("last_login"),
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Get user info error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.get("/sessions")
async def get_user_sessions(
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """Lấy danh sách session của user."""
    try:
        session_stats = session_service.get_session_stats(current_user["sub"])
        return {"success": True, "sessions": session_stats}
    except Exception as e:
        logger.error(f"Get sessions error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/change-password")
async def change_password(
    request: Request,
    password_data: Dict[str, str],
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """Đổi mật khẩu user."""
    try:
        current_password = password_data.get(
            "current_password"
        ) or password_data.get("old_password")
        new_password = password_data.get("new_password")

        if not current_password or not new_password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password and new password are required",
            )

        _validate_password_policy(new_password)

        user = user_service.get_user_by_id(current_user["sub"])
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
            )

        if not security_service.verify_password(
            current_password, user["hashed_password"]
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect",
            )

        hashed_password = security_service.hash_password(new_password)
        if not user_service.update_password(current_user["sub"], hashed_password):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to update password",
            )

        security_service.log_security_event(
            event_type="password_changed",
            user_id=current_user["sub"],
            ip_address=_client_ip(request),
            details={"method": "user_initiated"},
        )

        try:
            if email_service.should_send_notification(user, "security"):
                email_service.send_password_change_notification(
                    to_email=user["email"],
                    username=user.get("username", ""),
                    change_time=_utc_now(),
                )
        except Exception as mail_err:
            logger.warning(f"Failed to send password change notification email: {mail_err}")

        return {"success": True, "message": "Password changed successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error changing password: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )


@router.post("/2fa/toggle")
@router.post("/enable-2fa")
async def toggle_2fa(
    request: Request,
    toggle_data: Dict[str, bool],
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """Bật/tắt 2FA cho user."""
    try:
        enable = bool(
            toggle_data.get(
                "enable", toggle_data.get("enabled", False)
            )
        )

        user = user_service.get_user_by_id(current_user["sub"])
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
            )

        user_update = UserUpdate(twofa_enabled=enable)
        if not user_service.update_user(current_user["sub"], user_update):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to update 2FA settings",
            )

        security_service.log_security_event(
            event_type="2fa_toggled",
            user_id=current_user["sub"],
            ip_address=_client_ip(request),
            details={"enabled": enable},
        )

        try:
            if email_service.should_send_notification(user, "security"):
                email_service.send_security_alert(
                    to_email=user["email"],
                    username=user.get("username", ""),
                    alert_type="2FA Enabled" if enable else "2FA Disabled",
                    details={"ip": _client_ip(request), "twofa_enabled": enable},
                    timestamp=_utc_now(),
                )
        except Exception as mail_err:
            logger.warning(f"Failed to send 2FA toggle security alert email: {mail_err}")

        response: Dict[str, Any] = {
            "success": True,
            "message": f"2FA {'enabled' if enable else 'disabled'} successfully",
        }
        if enable:
            response["qr_code"] = "data:image/png;base64,mock-qr-code-data"
        return response
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error toggling 2FA: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error",
        )
