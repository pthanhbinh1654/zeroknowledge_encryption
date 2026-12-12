# app/core/config.py
# Đọc biến môi trường và xác thực cấu hình bằng Pydantic v2 Settings

import ctypes
import logging
import os
import shutil
import sys
from typing import List, Optional, Tuple

from dotenv import load_dotenv
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _detect_host_ram_and_disk_gb(storage_path: str = ".") -> Tuple[float, float]:
    """Detect real host RAM (GB) and free disk space (GB) without extra dependencies."""
    ram_gb = 4.0
    try:
        if sys.platform == "win32":
            class _MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", ctypes.c_ulong),
                    ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]
            stat = _MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                ram_gb = stat.ullTotalPhys / (1024 ** 3)
        elif os.path.exists("/proc/meminfo"):
            with open("/proc/meminfo", "r", encoding="utf-8") as fh:
                for line in fh:
                    if line.startswith("MemTotal:"):
                        kb = int(line.split()[1])
                        ram_gb = kb / (1024 ** 2)
                        break
        elif hasattr(os, "sysconf"):
            pages = os.sysconf("SC_PHYS_PAGES")
            page_size = os.sysconf("SC_PAGE_SIZE")
            if pages > 0 and page_size > 0:
                ram_gb = (pages * page_size) / (1024 ** 3)
    except Exception:
        ram_gb = 4.0

    free_disk_gb = 10.0
    try:
        probe_dir = storage_path if os.path.exists(storage_path) else "."
        free_disk_gb = shutil.disk_usage(probe_dir).free / (1024 ** 3)
    except Exception:
        free_disk_gb = 10.0

    return round(ram_gb, 2), round(free_disk_gb, 2)


def _compute_adaptive_upload_limit_bytes(ram_gb: float, free_disk_gb: float) -> int:
    """Compute a safe server upload ceiling based on measured RAM and free disk."""
    if ram_gb <= 2.5:
        ram_cap_mb = 100
    elif ram_gb <= 4.5:
        ram_cap_mb = 250
    elif ram_gb <= 8.5:
        ram_cap_mb = 500
    else:
        ram_cap_mb = 1024

    disk_cap_mb = max(50, int(free_disk_gb * 1024 * 0.25))
    effective_mb = max(50, min(ram_cap_mb, disk_cap_mb))
    return effective_mb * 1024 * 1024

load_dotenv()

logger = logging.getLogger(__name__)

_INSECURE_SECRET_PLACEHOLDERS = {
    "",
    "<CHANGE_ME>",
    "your-secret-key-change-in-production",
    "changeme",
    "dev-only-secret-key-change-before-production",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=True,
        extra="allow",
    )

    # Cấu hình ứng dụng
    APP_NAME: str = "Zero-Knowledge PQC File Encryption API"
    VERSION: str = "2.0.1"
    DEBUG: bool = False
    ENVIRONMENT: str = "development"
    TESTING: bool = False

    # Bảo mật
    SECRET_KEY: str = "dev-only-secret-key-change-before-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # Cơ sở dữ liệu: mặc định dùng SQLite nhúng (nhẹ, không cần container DB rời);
    # đặt DATABASE_BACKEND=mongodb khi triển khai với MongoDB (--profile full-s3)
    DATABASE_BACKEND: str = "sqlite"
    SQLITE_DB_PATH: str = "./data/vault.db"
    DATABASE_URL: Optional[str] = "mongodb://localhost:27017"
    DATABASE_NAME: str = "zero_knowledge_encryption"

    # Lưu trữ đối tượng mã hóa: mặc định dùng Local Encrypted Blob Volume;
    # đặt STORAGE_BACKEND=minio khi triển khai với MinIO/S3 (--profile full-s3)
    STORAGE_BACKEND: str = "local"
    LOCAL_STORAGE_PATH: str = "./data/blobs"
    MINIO_ENDPOINT: str = "localhost:9000"
    MINIO_ACCESS_KEY: str = "minioadmin"
    MINIO_SECRET_KEY: str = "minioadmin"
    MINIO_USE_SSL: bool = False
    MINIO_BUCKET_NAME: str = "encrypted-files"

    # Email (tùy chọn — bỏ qua OTP email khi chưa cấu hình SMTP)
    SMTP_SERVER: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USE_TLS: bool = True
    SMTP_USERNAME: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    FROM_EMAIL: Optional[str] = None
    FROM_NAME: str = "Zero-Knowledge Encryption System"

    # CORS
    ALLOWED_ORIGINS: List[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://localhost:5173",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:5173",
        ]
    )

    # Upload file: 0 = auto-detect from host RAM & free disk space (override via MAX_FILE_SIZE env)
    MAX_FILE_SIZE: int = 0
    HOST_RAM_GB: float = 0.0
    FREE_DISK_GB: float = 0.0
    ALLOWED_EXTENSIONS: List[str] = Field(
        default_factory=lambda: [
            ".pdf", ".doc", ".docx", ".txt", ".jpg", ".jpeg", ".png", ".zip", ".rar",
            ".xls", ".xlsx", ".ppt", ".pptx", ".csv", ".gif", ".bmp", ".svg", ".mp3",
            ".mp4", ".avi", ".mov", ".mkv", ".webm", ".7z", ".tar", ".gz",
            ".enc", ".encrypted", ".zkenc",
        ]
    )

    # OTP
    OTP_LENGTH: int = 6
    OTP_EXPIRE_MINUTES: int = 5

    # Cấu hình mã hóa
    ENCRYPTION_KEY_SIZE: int = 32
    ARGON2_TIME_COST: int = 2
    ARGON2_MEMORY_COST: int = 65536
    ARGON2_PARALLELISM: int = 1

    # hCaptcha Configuration
    HCAPTCHA_SITE_KEY: str = ""
    HCAPTCHA_SECRET_KEY: str = ""
    HCAPTCHA_ENABLED: bool = False

    # Rate Limiting
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_WINDOW: int = 300  # 5 minutes
    RATE_LIMIT_MAX_REQUESTS: int = 100

    # Security
    MAX_LOGIN_ATTEMPTS: int = 5
    ACCOUNT_LOCKOUT_DURATION: int = 300  # 5 minutes
    PASSWORD_MIN_LENGTH: int = 8
    PASSWORD_REQUIRE_SPECIAL: bool = True

    # Session Management
    SESSION_TIMEOUT_MINUTES: int = 30
    MAX_SESSIONS_PER_USER: int = 5

    @model_validator(mode="after")
    def _validate_security_settings(self) -> "Settings":
        ram_gb, free_disk_gb = _detect_host_ram_and_disk_gb(self.LOCAL_STORAGE_PATH)
        self.HOST_RAM_GB = ram_gb
        self.FREE_DISK_GB = free_disk_gb
        if self.MAX_FILE_SIZE <= 0:
            self.MAX_FILE_SIZE = _compute_adaptive_upload_limit_bytes(ram_gb, free_disk_gb)

        if self.HCAPTCHA_SECRET_KEY in {"", "<CHANGE_ME>"}:
            self.HCAPTCHA_ENABLED = False

        if self.ENVIRONMENT.lower() == "production" and not self.TESTING:
            if (
                self.SECRET_KEY in _INSECURE_SECRET_PLACEHOLDERS
                or len(self.SECRET_KEY.strip()) < 32
            ):
                raise ValueError(
                    "Refusing to start in production with an insecure or short SECRET_KEY. "
                    "Generate a 32+ character secret with: "
                    'python -c "import secrets; print(secrets.token_hex(32))"'
                )
        return self


settings = Settings()
