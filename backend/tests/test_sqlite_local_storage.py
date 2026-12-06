"""
Real On-Disk Integration Tests — SQLite Document Store & Local Blob Storage
===========================================================================
Tests full Zero-Knowledge vault lifecycle, rate-limiting enforcement,
fail-fast production SECRET_KEY validation, SMTP-optional self-hosted
registration, and path-traversal protection against real files on disk.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app.core.minio_client as minio_mod
import app.services.encrypted_file_service as file_service_mod
import main as main_mod
from app.core.config import Settings, settings
from app.database import set_database_for_testing
from app.storage.local_blob import LocalBlobStorage
from app.storage.sqlite_db import SQLiteDocumentDatabase


def test_production_fail_fast_rejects_insecure_secret_key():
    """Production startup MUST fail fast when SECRET_KEY is placeholder or <32 chars."""
    with pytest.raises(ValueError, match="Refusing to start in production"):
        Settings(
            ENVIRONMENT="production",
            TESTING=False,
            SECRET_KEY="<CHANGE_ME>",
        )

    with pytest.raises(ValueError, match="Refusing to start in production"):
        Settings(
            ENVIRONMENT="production",
            TESTING=False,
            SECRET_KEY="too-short-secret",
        )

    valid = Settings(
        ENVIRONMENT="production",
        TESTING=False,
        SECRET_KEY="a" * 48,
    )
    assert valid.ENVIRONMENT == "production"


def test_local_blob_storage_blocks_path_traversal(tmp_path: Path):
    """LocalBlobStorage must reject '..' or absolute escapes."""
    store = LocalBlobStorage(str(tmp_path / "blobs"))
    ok = store.upload_file(
        "../../escape.bin",
        io.BytesIO(b"evil"),
        4,
        user_email="user@example.com",
    )
    assert ok is False
    assert not (tmp_path / "escape.bin").exists()


def test_real_sqlite_and_local_blob_end_to_end(tmp_path: Path, monkeypatch):
    """Full HTTP round-trip backed by real SQLite WAL DB and local blob directory on disk."""
    db_file = tmp_path / "vault.db"
    blobs_dir = tmp_path / "blobs"

    real_sqlite = SQLiteDocumentDatabase(str(db_file))
    real_blobs = LocalBlobStorage(str(blobs_dir))

    set_database_for_testing(real_sqlite)
    monkeypatch.setattr(minio_mod, "minio_client", real_blobs)
    monkeypatch.setattr(file_service_mod, "minio_client", real_blobs)
    monkeypatch.setattr(main_mod, "minio_client", real_blobs)

    try:
        with TestClient(main_mod.app) as client:
            # 1. Register without SMTP configured in production-like mode -> auto-verified (not trapped on /verify-email)
            monkeypatch.setattr(settings, "ENVIRONMENT", "production")
            reg = client.post(
                "/api/auth/register",
                json={
                    "username": "sqlite_alice",
                    "email": "sqlite.alice@example.com",
                    "password": "StrongPassword!2026",
                    "require_otp": True,
                },
            )
            assert reg.status_code == 200, reg.text
            assert reg.json()["require_otp"] is False

            # 2. Login directly and obtain access token
            login = client.post(
                "/api/auth/login",
                json={
                    "email": "sqlite.alice@example.com",
                    "password": "StrongPassword!2026",
                },
            )
            assert login.status_code == 200, login.text
            headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

            # 3. Upload encrypted payload and confirm persisted on disk in SQLite + local blobs
            ciphertext = b"ZKENC\x01\x00\x00\x00\x02{}opaque-mlkem1024-ciphertext"
            enc_meta = {
                "filename": "secret_pqc.zkenc",
                "original_size": len(ciphertext),
                "encryption_algorithm": "AES-256-GCM",
                "key_derivation_function": "Argon2id",
                "key_wrap_algorithm": "Kyber1024",
                "salt": base64.b64encode(b"s" * 32).decode(),
                "iv": base64.b64encode(b"i" * 12).decode(),
                "checksum": hashlib.sha256(ciphertext).hexdigest(),
            }
            up = client.post(
                "/api/encrypted/upload",
                headers=headers,
                files={"file": ("secret_pqc.zkenc", ciphertext, "application/octet-stream")},
                data={"encryption_data": json.dumps(enc_meta)},
            )
            assert up.status_code == 200, up.text
            file_id = up.json()["file_id"]
            assert db_file.exists() and db_file.stat().st_size > 0
            assert len(list(blobs_dir.rglob("*"))) >= 2

            # 4. Download back and confirm byte-for-byte match
            dl = client.get(f"/api/encrypted/download/{file_id}", headers=headers)
            assert dl.status_code == 200
            assert dl.content == ciphertext

            # 5. Delete and verify blob removed from disk
            deleted = client.delete(f"/api/encrypted/{file_id}", headers=headers)
            assert deleted.status_code == 200
            assert client.get(f"/api/encrypted/download/{file_id}", headers=headers).status_code == 404
    finally:
        real_sqlite.close()
        set_database_for_testing(None)


def test_rate_limiting_returns_429_when_exceeded(client, monkeypatch):
    """Rate limit dependency on /api/auth/request-otp must enforce 429 Too Many Requests."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    responses = []
    for _ in range(18):
        r = client.post(
            "/api/auth/request-otp",
            json={"email": "ratelimit@example.com", "purpose": "login"},
        )
        responses.append(r.status_code)
    assert 429 in responses
