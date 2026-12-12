"""
Encrypted Object Storage Facade
===============================
Supports LocalBlobStorage (default, zero external containers) and MinIO/S3
(`STORAGE_BACKEND=minio`) behind a single uniform `minio_client` proxy.
"""

import hashlib
import logging
import re
from typing import Any, BinaryIO, Optional

from minio import Minio
from minio.error import S3Error

from app.core.config import settings
from app.storage.local_blob import LocalBlobStorage

logger = logging.getLogger(__name__)


class MinIOClient:
    """MinIO Client wrapper cho việc lưu trữ file mã hóa."""

    def __init__(self):
        self.client = Minio(
            settings.MINIO_ENDPOINT,
            access_key=settings.MINIO_ACCESS_KEY,
            secret_key=settings.MINIO_SECRET_KEY,
            secure=settings.MINIO_USE_SSL,
        )
        self.default_bucket_name = settings.MINIO_BUCKET_NAME
        self.bucket_name = settings.MINIO_BUCKET_NAME
        self._checked_buckets: set[str] = set()

    def _get_user_bucket_name(self, user_email: str) -> str:
        """Tạo tên bucket hợp lệ theo chuẩn S3 (3-63 ký tự, lowercase)."""
        normalized = user_email.strip().lower()
        slug = re.sub(r"[^a-z0-9-]", "-", normalized)
        slug = re.sub(r"-+", "-", slug).strip("-")
        if not slug:
            slug = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]
        bucket_name = f"user-{slug}"
        if len(bucket_name) > 63:
            digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:10]
            bucket_name = f"{bucket_name[:52].rstrip('-')}-{digest}"
        return bucket_name

    def _ensure_bucket_exists(self, bucket_name: str) -> bool:
        if bucket_name in self._checked_buckets:
            return True
        try:
            if not self.client.bucket_exists(bucket_name):
                self.client.make_bucket(bucket_name)
                logger.info(f"Created MinIO bucket: {bucket_name}")
            self._checked_buckets.add(bucket_name)
            return True
        except Exception as e:
            logger.warning(f"MinIO not available for bucket {bucket_name}: {e}")
            return False

    def _check_connection(self, bucket_name: Optional[str] = None) -> bool:
        target_bucket = bucket_name or self.default_bucket_name
        return self._ensure_bucket_exists(target_bucket)

    def upload_file(
        self,
        file_name: str,
        file_data: BinaryIO,
        file_size: int,
        user_email: Optional[str] = None,
    ) -> bool:
        try:
            bucket_name = (
                self._get_user_bucket_name(user_email)
                if user_email
                else self.default_bucket_name
            )
            if not self._check_connection(bucket_name):
                logger.error(f"MinIO not available for bucket: {bucket_name}")
                return False

            self.client.put_object(
                bucket_name=bucket_name,
                object_name=file_name,
                data=file_data,
                length=file_size,
                content_type="application/octet-stream",
                metadata={
                    "encryption": "true",
                    "user_email": user_email or "unknown",
                },
            )
            logger.info(f"Uploaded encrypted file: {file_name} to bucket: {bucket_name}")
            return True
        except (S3Error, Exception) as e:
            logger.error(f"Error uploading file to MinIO: {e}")
            return False

    def download_file(
        self, file_name: str, user_email: Optional[str] = None
    ) -> Optional[bytes]:
        buckets_to_try = []
        if user_email:
            buckets_to_try.append(self._get_user_bucket_name(user_email))
        if self.default_bucket_name not in buckets_to_try:
            buckets_to_try.append(self.default_bucket_name)

        for bucket_name in buckets_to_try:
            response = None
            try:
                response = self.client.get_object(bucket_name, file_name)
                return response.read()
            except (S3Error, Exception) as e:
                logger.debug(f"Object {file_name} not fetched from {bucket_name}: {e}")
            finally:
                if response is not None:
                    try:
                        response.close()
                        response.release_conn()
                    except Exception as close_err:
                        logger.debug(f"Ignored MinIO response close error: {close_err}")
        logger.error(f"Error downloading file from MinIO: {file_name}")
        return None

    def download_file_stream(
        self, file_name: str, user_email: Optional[str] = None
    ):
        try:
            bucket_name = (
                self._get_user_bucket_name(user_email)
                if user_email
                else self.default_bucket_name
            )
            return self.client.get_object(bucket_name, file_name)
        except (S3Error, Exception) as e:
            logger.error(f"Error streaming file from MinIO: {e}")
            return None

    def delete_file(
        self, file_name: str, user_email: Optional[str] = None
    ) -> bool:
        try:
            bucket_name = (
                self._get_user_bucket_name(user_email)
                if user_email
                else self.default_bucket_name
            )
            self.client.remove_object(bucket_name, file_name)
            logger.info(f"Deleted file from MinIO: {file_name} from bucket: {bucket_name}")
            return True
        except (S3Error, Exception) as e:
            logger.error(f"Error deleting file from MinIO: {e}")
            return False

    def file_exists(
        self, file_name: str, user_email: Optional[str] = None
    ) -> bool:
        try:
            bucket_name = (
                self._get_user_bucket_name(user_email)
                if user_email
                else self.default_bucket_name
            )
            self.client.stat_object(bucket_name, file_name)
            return True
        except (S3Error, Exception):
            return False

    def list_user_files(self, user_email: str) -> list:
        try:
            bucket_name = self._get_user_bucket_name(user_email)
            if not self.client.bucket_exists(bucket_name):
                return []
            return list(self.client.list_objects(bucket_name))
        except (S3Error, Exception) as e:
            logger.error(f"Error listing files for user {user_email}: {e}")
            return []


def create_storage_client() -> Any:
    """Instantiate active encrypted object storage backend based on settings."""
    if settings.STORAGE_BACKEND.lower() == "minio":
        return MinIOClient()
    return LocalBlobStorage(
        base_dir=settings.LOCAL_STORAGE_PATH,
        default_bucket_name=settings.MINIO_BUCKET_NAME,
    )


minio_client: Any = create_storage_client()


def get_minio_client() -> Any:
    """Return underlying MinIO SDK client if MinIO backend is active, else storage client."""
    return getattr(minio_client, "client", minio_client)
