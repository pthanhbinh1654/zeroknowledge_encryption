# main.py
# Khởi động FastAPI và quản lý vòng đời kết nối dịch vụ

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.activity import router as activity_router
from app.api.analytics import router as analytics_router
from app.api.auth import router as auth_router
from app.api.crypto import router as crypto_router
from app.api.dashboard import router as dashboard_router
from app.api.encrypted_file import router as encrypted_file_router
from app.api.handoff import router as handoff_router
from app.api.security import router as security_router
from app.api.user import router as user_router
from app.core.config import settings
from app.core.minio_client import minio_client
from app.database import close_connection, ping_database

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Quản lý lifecycle của ứng dụng."""
    db_backend = settings.DATABASE_BACKEND.lower()
    storage_backend = settings.STORAGE_BACKEND.lower()
    try:
        ping_database()
        logger.info(f"Kết nối database thành công (backend={db_backend})")
        storage_ok = minio_client._check_connection(minio_client.default_bucket_name)
        app.state.minio_ok = bool(storage_ok)
        if storage_ok:
            logger.info(
                f"Khởi tạo encrypted storage thành công (backend={storage_backend}, bucket='{minio_client.default_bucket_name}')"
            )
        else:
            logger.warning(
                f"Storage ({storage_backend}) không khả dụng: sẽ chạy ở chế độ degrade"
            )
    except Exception as e:
        if settings.TESTING:
            logger.warning(f"Bỏ qua kiểm tra kết nối khi chạy test: {e}")
            app.state.minio_ok = False
        else:
            logger.error(f"Kết nối database ({db_backend}) thất bại: {e}")
            raise

    yield

    close_connection()
    logger.info(f"Đã đóng kết nối database ({db_backend})")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="Hệ thống mã hóa file kháng lượng tử - Zero-Knowledge Quantum-Resistant File Encryption System",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Cấu hình CORS an toàn: không mở wildcard ngrok trong môi trường production
_explicit_allowed_origins = [o for o in settings.ALLOWED_ORIGINS if "*" not in o]
_dev_origin_regex = (
    r"^https?:\/\/(?:localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3})(?::\d+)?$"
    if (settings.DEBUG or settings.ENVIRONMENT.lower() == "development")
    else None
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_explicit_allowed_origins,
    allow_origin_regex=_dev_origin_regex,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
    expose_headers=[
        "X-File-Metadata",
        "X-Zero-Knowledge",
        "X-Drop-Burned",
        "X-Downloads-Remaining",
        "Content-Disposition",
    ],
    max_age=3600,
)

app.include_router(auth_router, prefix="/api/auth", tags=["Authentication"])
app.include_router(user_router, prefix="/api/user", tags=["User"])
app.include_router(encrypted_file_router, prefix="/api/encrypted", tags=["Encrypted Files"])
app.include_router(handoff_router, prefix="/api/handoff", tags=["Zero-Knowledge Handoff"])
app.include_router(analytics_router, prefix="/api/analytics", tags=["Analytics"])
app.include_router(dashboard_router, prefix="/api/dashboard", tags=["Dashboard"])
app.include_router(crypto_router, prefix="/api/crypto", tags=["Cryptography"])
app.include_router(security_router, prefix="/api/security", tags=["Security"])
app.include_router(activity_router, prefix="/api/activity", tags=["Activity Logging"])


@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "message": "Quantum-Resistant File Encryption API",
        "version": settings.VERSION,
        "status": "active",
        "docs": "/docs",
        "zero_knowledge": {
            "enabled": True,
            "principles": [
                "no_original_data",
                "no_private_keys",
                "no_plaintext_passwords",
                "client_side_encryption",
                "server_blind_storage",
                "end_to_end_encryption",
            ],
        },
    }


@app.get("/api/limits")
async def get_server_limits():
    """Expose dynamically measured server upload limits to synchronize frontend guards."""
    max_bytes = int(settings.MAX_FILE_SIZE)
    return {
        "max_upload_bytes": max_bytes,
        "max_upload_mb": round(max_bytes / (1024 * 1024)),
        "host_ram_gb": settings.HOST_RAM_GB,
        "free_disk_gb": settings.FREE_DISK_GB,
    }


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    db_ok = True
    try:
        ping_database()
    except Exception:
        db_ok = False

    minio_ok = getattr(app.state, "minio_ok", None)
    if minio_ok is None:
        try:
            minio_ok = minio_client._check_connection()
        except Exception:
            minio_ok = False

    return {
        "status": "healthy" if (db_ok and minio_ok) else "degraded",
        "backends": {
            "database": settings.DATABASE_BACKEND.lower(),
            "storage": settings.STORAGE_BACKEND.lower(),
        },
        "limits": {
            "max_upload_bytes": int(settings.MAX_FILE_SIZE),
            "max_upload_mb": round(int(settings.MAX_FILE_SIZE) / (1024 * 1024)),
            "host_ram_gb": settings.HOST_RAM_GB,
            "free_disk_gb": settings.FREE_DISK_GB,
        },
        "services": {
            "database": db_ok,
            "storage": bool(minio_ok),
            "mongodb": db_ok,
            "minio": bool(minio_ok),
        },
        "minio": {
            "bucket": getattr(minio_client, "default_bucket_name", None),
        },
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
    )
