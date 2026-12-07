# app/core/config.py
# Đọc biến môi trường và xác thực cấu hình bằng Pydantic v2 Settings

import logging
from typing import List, Optional

from dotenv import load_dotenv
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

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
    VERSION: str = "1.1.1"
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

    # Upload file
    MAX_FILE_SIZE: int = 100 * 1024 * 1024  # 100MB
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
