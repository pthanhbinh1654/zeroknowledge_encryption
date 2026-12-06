"""
Local Encrypted Blob Storage
============================
Filesystem-backed object storage matching the MinIOClient interface.
Enforces per-user directory isolation, strict path-traversal prevention,
and atomic file replacement so self-hosted deployments run cleanly without
requiring a separate MinIO container.
"""

from __future__ import annotations

import hashlib
import io
import logging
import os
import re
import tempfile
from pathlib import Path
from typing import BinaryIO, Optional

logger = logging.getLogger(__name__)


class LocalBlobStorage:
    """Drop-in local filesystem replacement for MinIOClient."""

    def __init__(self, base_dir: str, default_bucket_name: str = "encrypted-files"):
        self.base_dir = Path(base_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.default_bucket_name = default_bucket_name
        self.bucket_name = default_bucket_name

    def _get_user_bucket_name(self, user_email: str) -> str:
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

    def _resolve_object_path(self, bucket_name: str, file_name: str) -> Path:
        safe_bucket = re.sub(r"[^a-zA-Z0-9._-]", "_", bucket_name)
        bucket_dir = (self.base_dir / safe_bucket).resolve()
        bucket_dir.relative_to(self.base_dir)
        bucket_dir.mkdir(parents=True, exist_ok=True)

        # Preserve nested paths safely while blocking '..' or absolute escapes
        rel = Path(file_name.lstrip("/\\"))
        if rel.is_absolute() or ".." in rel.parts:
            raise ValueError("Invalid object path")
        target = (bucket_dir / rel).resolve()
        target.relative_to(bucket_dir)
        target.parent.mkdir(parents=True, exist_ok=True)
        return target

    def _check_connection(self, bucket_name: Optional[str] = None) -> bool:
        try:
            target = self.base_dir / (bucket_name or self.default_bucket_name)
            target.mkdir(parents=True, exist_ok=True)
            return os.access(target, os.W_OK)
        except Exception as exc:
            logger.error(f"LocalBlobStorage not writable: {exc}")
            return False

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
            target = self._resolve_object_path(bucket_name, file_name)
            raw = file_data.read() if hasattr(file_data, "read") else bytes(file_data)

            fd, tmp_path = tempfile.mkstemp(dir=str(target.parent), prefix=".upload_")
            try:
                with os.fdopen(fd, "wb") as handle:
                    handle.write(raw)
                os.replace(tmp_path, target)
            except Exception:
                if os.path.exists(tmp_path):
                    os.unlink(tmp_path)
                raise

            logger.info(
                f"Stored encrypted blob locally: {bucket_name}/{file_name} ({len(raw)} bytes)"
            )
            return True
        except Exception as exc:
            logger.error(f"Error storing file locally: {exc}")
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
            try:
                target = self._resolve_object_path(bucket_name, file_name)
                if target.is_file():
                    return target.read_bytes()
            except Exception as exc:
                logger.debug(f"Local blob lookup failed for {bucket_name}/{file_name}: {exc}")
        return None

    def download_file_stream(
        self, file_name: str, user_email: Optional[str] = None
    ) -> Optional[BinaryIO]:
        data = self.download_file(file_name, user_email=user_email)
        return io.BytesIO(data) if data is not None else None

    def delete_file(
        self, file_name: str, user_email: Optional[str] = None
    ) -> bool:
        buckets_to_try = []
        if user_email:
            buckets_to_try.append(self._get_user_bucket_name(user_email))
        if self.default_bucket_name not in buckets_to_try:
            buckets_to_try.append(self.default_bucket_name)

        removed = False
        for bucket_name in buckets_to_try:
            try:
                target = self._resolve_object_path(bucket_name, file_name)
                if target.is_file():
                    target.unlink()
                    removed = True
            except Exception as exc:
                logger.error(f"Error deleting local blob {bucket_name}/{file_name}: {exc}")
        return removed

    def file_exists(
        self, file_name: str, user_email: Optional[str] = None
    ) -> bool:
        bucket_name = (
            self._get_user_bucket_name(user_email)
            if user_email
            else self.default_bucket_name
        )
        try:
            return self._resolve_object_path(bucket_name, file_name).is_file()
        except Exception:
            return False

    def list_user_files(self, user_email: str) -> list:
        bucket_name = self._get_user_bucket_name(user_email)
        bucket_dir = self.base_dir / bucket_name
        if not bucket_dir.exists():
            return []
        return [
            str(p.relative_to(bucket_dir).as_posix())
            for p in bucket_dir.rglob("*")
            if p.is_file()
        ]
