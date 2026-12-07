"""
Zero-Knowledge Handoff API
==========================
Anonymous, zero-knowledge endpoints powering two real-world workflows:
1. One-Time Self-Destructing Drops (/api/handoff/drops):
   - Browser encrypts file/secret with a 256-bit key kept strictly in the URL
     fragment (#key). The server only stores opaque ciphertext + burn rules
     and deletes the blob immediately once remaining downloads hit 0.
2. Post-Quantum Secure Receive Links / Dropzones (/api/handoff/requests):
   - Owner's browser generates an ML-KEM-1024 (or X25519) keypair locally and
     publishes ONLY the public key in a shareable request link (/r/<id>).
   - Senders drop files into the link; their browser encrypts automatically
     with the owner's public key before upload. Only the owner (with X-Owner-Token
     + local private key) can retrieve and decrypt submissions.
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import secrets
import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.minio_client import minio_client
from app.core.security import require_rate_limit
from app.database import get_database

logger = logging.getLogger(__name__)
router = APIRouter()

HANDOFF_BUCKET = "zk-handoff"
_handoff_lock = threading.Lock()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


# ==================================================
# 1. ONE-TIME SELF-DESTRUCTING DROPS (/drops)
# ==================================================


@router.post(
    "/drops",
    dependencies=[Depends(require_rate_limit("upload"))],
)
async def create_drop(
    file: UploadFile = File(...),
    metadata_json: str = Form(...),
):
    """Store opaque client-encrypted drop; decryption key never touches the server."""
    try:
        meta = json.loads(metadata_json)
        if not isinstance(meta, dict):
            raise ValueError("metadata_json must be a JSON object")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid metadata_json: {exc}",
        )

    raw_bytes = await file.read()
    if raw_bytes is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Encrypted payload cannot be missing",
        )
    if settings.MAX_FILE_SIZE and len(raw_bytes) > settings.MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Payload exceeds limit ({settings.MAX_FILE_SIZE} bytes)",
        )

    iv = str(meta.get("iv") or "").strip()
    auth_tag = str(meta.get("auth_tag") or "").strip()
    if not iv or not auth_tag:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing required iv or auth_tag in metadata",
        )

    max_downloads = int(meta.get("max_downloads", 1))
    if max_downloads < 1 or max_downloads > 20:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="max_downloads must be between 1 and 20",
        )

    ttl_hours = int(meta.get("ttl_hours", 24))
    if ttl_hours < 1 or ttl_hours > 168:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="ttl_hours must be between 1 and 168 (7 days)",
        )

    drop_id = secrets.token_urlsafe(12)
    object_name = f"drops/{drop_id}.bin"
    stored = minio_client.upload_file(
        object_name,
        io.BytesIO(raw_bytes),
        len(raw_bytes),
        user_email=HANDOFF_BUCKET,
    )
    if not stored:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to store encrypted drop",
        )

    now = _utc_now()
    expires_at = now + timedelta(hours=ttl_hours)

    db = get_database()
    db.handoff_drops.insert_one(
        {
            "drop_id": drop_id,
            "object_name": object_name,
            "filename": str(meta.get("filename") or "secret.bin")[:255],
            "content_type": str(meta.get("content_type") or "application/octet-stream")[:120],
            "is_text": bool(meta.get("is_text", False)),
            "original_size": int(meta.get("original_size", len(raw_bytes))),
            "encrypted_size": len(raw_bytes),
            "iv": iv,
            "auth_tag": auth_tag,
            "has_pin": bool(meta.get("has_pin", False)),
            "pin_salt": str(meta.get("pin_salt") or ""),
            "signature": meta.get("signature"),
            "signature_algorithm": meta.get("signature_algorithm"),
            "signer_public_key": meta.get("signer_public_key"),
            "max_downloads": max_downloads,
            "downloads_remaining": max_downloads,
            "burned": False,
            "created_at": now,
            "expires_at": expires_at,
        }
    )

    return {
        "success": True,
        "drop_id": drop_id,
        "expires_at": expires_at.isoformat() + "Z",
        "max_downloads": max_downloads,
    }


def _load_active_drop(drop_id: str) -> Dict[str, Any]:
    db = get_database()
    doc = db.handoff_drops.find_one({"drop_id": drop_id})
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Drop not found or already destroyed",
        )

    now = _utc_now()
    expires_at = doc.get("expires_at")
    is_expired = isinstance(expires_at, datetime) and now >= expires_at
    if doc.get("burned") or doc.get("downloads_remaining", 0) <= 0 or is_expired:
        if not doc.get("burned"):
            minio_client.delete_file(doc["object_name"], user_email=HANDOFF_BUCKET)
            db.handoff_drops.update_one(
                {"drop_id": drop_id},
                {"$set": {"burned": True, "downloads_remaining": 0}},
            )
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This secret link has expired or self-destructed after download",
        )
    return doc


@router.get("/drops/{drop_id}/meta")
async def get_drop_metadata(drop_id: str):
    """Fetch non-secret display metadata so recipient sees file info before claiming."""
    doc = _load_active_drop(drop_id)
    expires_at = doc.get("expires_at")
    return {
        "drop_id": doc["drop_id"],
        "filename": doc["filename"],
        "content_type": doc["content_type"],
        "is_text": doc.get("is_text", False),
        "original_size": doc["original_size"],
        "encrypted_size": doc["encrypted_size"],
        "iv": doc["iv"],
        "auth_tag": doc["auth_tag"],
        "has_pin": doc.get("has_pin", False),
        "pin_salt": doc.get("pin_salt", ""),
        "signature": doc.get("signature"),
        "signature_algorithm": doc.get("signature_algorithm"),
        "signer_public_key": doc.get("signer_public_key"),
        "downloads_remaining": doc["downloads_remaining"],
        "max_downloads": doc["max_downloads"],
        "expires_at": (expires_at.isoformat() + "Z") if isinstance(expires_at, datetime) else None,
    }


@router.post("/drops/{drop_id}/claim")
async def claim_drop(drop_id: str):
    """Stream ciphertext to recipient and burn the drop atomically (prevents TOCTOU race)."""
    with _handoff_lock:
        doc = _load_active_drop(drop_id)
        remaining = max(0, int(doc.get("downloads_remaining", 1)) - 1)
        burned = remaining == 0
        db = get_database()
        db.handoff_drops.update_one(
            {"drop_id": drop_id},
            {"$set": {"downloads_remaining": remaining, "burned": burned}},
        )
        payload = minio_client.download_file(doc["object_name"], user_email=HANDOFF_BUCKET)
        if payload is None:
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Encrypted payload is no longer available",
            )
        if burned:
            minio_client.delete_file(doc["object_name"], user_email=HANDOFF_BUCKET)

    return StreamingResponse(
        io.BytesIO(payload),
        media_type="application/octet-stream",
        headers={
            "X-Downloads-Remaining": str(remaining),
            "X-Drop-Burned": "true" if burned else "false",
            "Cache-Control": "no-store",
        },
    )


# ==================================================
# 2. POST-QUANTUM SECURE RECEIVE LINKS (/requests)
# ==================================================


class CreateRequestLinkBody(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    description: str = Field(default="", max_length=500)
    kem_algorithm: str = Field(default="Kyber1024")
    public_key_b64: str = Field(..., min_length=20)
    ttl_hours: int = Field(default=72, ge=1, le=168)
    max_files: int = Field(default=5, ge=1, le=20)


@router.post(
    "/requests",
    dependencies=[Depends(require_rate_limit("upload"))],
)
async def create_receive_request(body: CreateRequestLinkBody):
    """Create a public dropzone link backed by the owner's ML-KEM-1024/X25519 public key."""
    if body.kem_algorithm not in {"Kyber1024", "X25519"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="kem_algorithm must be Kyber1024 or X25519",
        )

    request_id = secrets.token_urlsafe(10)
    owner_token = secrets.token_urlsafe(24)
    now = _utc_now()
    expires_at = now + timedelta(hours=body.ttl_hours)

    db = get_database()
    db.handoff_requests.insert_one(
        {
            "request_id": request_id,
            "title": body.title.strip(),
            "description": body.description.strip(),
            "kem_algorithm": body.kem_algorithm,
            "public_key_b64": body.public_key_b64.strip(),
            "owner_token_hash": _hash_token(owner_token),
            "max_files": body.max_files,
            "received_count": 0,
            "created_at": now,
            "expires_at": expires_at,
        }
    )

    return {
        "success": True,
        "request_id": request_id,
        "owner_token": owner_token,
        "expires_at": expires_at.isoformat() + "Z",
    }


def _load_request_doc(request_id: str) -> Dict[str, Any]:
    db = get_database()
    doc = db.handoff_requests.find_one({"request_id": request_id})
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receive link not found",
        )
    expires_at = doc.get("expires_at")
    if isinstance(expires_at, datetime) and _utc_now() >= expires_at:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This receive link has expired",
        )
    return doc


def _verify_owner_token(doc: Dict[str, Any], owner_token: Optional[str]) -> None:
    if not owner_token or not secrets.compare_digest(
        _hash_token(owner_token), doc.get("owner_token_hash", "")
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing owner token",
        )


@router.get("/requests/{request_id}")
async def get_receive_request_public(request_id: str):
    """Public metadata + recipient public key for anyone uploading to this dropzone."""
    doc = _load_request_doc(request_id)
    expires_at = doc.get("expires_at")
    remaining = max(0, int(doc.get("max_files", 5)) - int(doc.get("received_count", 0)))
    return {
        "request_id": doc["request_id"],
        "title": doc["title"],
        "description": doc["description"],
        "kem_algorithm": doc["kem_algorithm"],
        "public_key_b64": doc["public_key_b64"],
        "remaining_slots": remaining,
        "max_files": doc["max_files"],
        "expires_at": (expires_at.isoformat() + "Z") if isinstance(expires_at, datetime) else None,
    }


@router.post(
    "/requests/{request_id}/submit",
    dependencies=[Depends(require_rate_limit("upload"))],
)
async def submit_to_receive_request(
    request_id: str,
    file: UploadFile = File(...),
    metadata_json: str = Form(...),
    sender_note: str = Form(default=""),
):
    """Accept an already-encrypted submission (wrapped with owner's public key)."""
    doc = _load_request_doc(request_id)
    if int(doc.get("received_count", 0)) >= int(doc.get("max_files", 5)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This receive link has reached its maximum number of submissions",
        )

    try:
        metadata = json.loads(metadata_json)
        if not isinstance(metadata, dict) or not metadata.get("wrappedKey"):
            raise ValueError("Missing wrappedKey in hybrid encryption metadata")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid metadata_json: {exc}",
        )

    raw_bytes = await file.read()
    if raw_bytes is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Encrypted payload cannot be missing",
        )
    if settings.MAX_FILE_SIZE and len(raw_bytes) > settings.MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Payload exceeds limit ({settings.MAX_FILE_SIZE} bytes)",
        )

    submission_id = secrets.token_urlsafe(10)
    object_name = f"requests/{request_id}/{submission_id}.bin"

    # Atomically reserve a submission slot before writing blob to prevent TOCTOU bypass of max_files
    with _handoff_lock:
        doc = _load_request_doc(request_id)
        if int(doc.get("received_count", 0)) >= int(doc.get("max_files", 5)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This receive link has reached its maximum number of submissions",
            )
        stored = minio_client.upload_file(
            object_name,
            io.BytesIO(raw_bytes),
            len(raw_bytes),
            user_email=HANDOFF_BUCKET,
        )
        if not stored:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to store encrypted submission",
            )

        now = _utc_now()
        db = get_database()
        db.handoff_submissions.insert_one(
            {
                "submission_id": submission_id,
                "request_id": request_id,
                "object_name": object_name,
                "filename": str(metadata.get("filename") or file.filename or "document.bin")[:255],
                "original_size": int(metadata.get("originalSize", len(raw_bytes))),
                "encrypted_size": len(raw_bytes),
                "sender_note": sender_note.strip()[:300],
                "metadata": metadata,
                "received_at": now,
            }
        )
        db.handoff_requests.update_one(
            {"request_id": request_id},
            {"$inc": {"received_count": 1}},
        )

    return {
        "success": True,
        "submission_id": submission_id,
        "received_at": now.isoformat() + "Z",
    }


@router.get("/requests/{request_id}/submissions")
async def list_request_submissions(
    request_id: str,
    x_owner_token: Optional[str] = Header(default=None),
):
    """Owner-only inbox listing of encrypted submissions."""
    doc = _load_request_doc(request_id)
    _verify_owner_token(doc, x_owner_token)

    db = get_database()
    rows = list(
        db.handoff_submissions.find({"request_id": request_id}).sort("received_at", -1)
    )
    items: List[Dict[str, Any]] = []
    for row in rows:
        received_at = row.get("received_at")
        items.append(
            {
                "submission_id": row["submission_id"],
                "filename": row["filename"],
                "original_size": row["original_size"],
                "encrypted_size": row["encrypted_size"],
                "sender_note": row.get("sender_note", ""),
                "metadata": row["metadata"],
                "received_at": (
                    received_at.isoformat() + "Z"
                    if isinstance(received_at, datetime)
                    else None
                ),
            }
        )

    return {
        "request_id": request_id,
        "title": doc["title"],
        "kem_algorithm": doc["kem_algorithm"],
        "submissions": items,
    }


@router.get("/requests/{request_id}/submissions/{submission_id}/download")
async def download_request_submission(
    request_id: str,
    submission_id: str,
    x_owner_token: Optional[str] = Header(default=None),
):
    """Owner-only download of an opaque encrypted submission blob."""
    doc = _load_request_doc(request_id)
    _verify_owner_token(doc, x_owner_token)

    db = get_database()
    sub = db.handoff_submissions.find_one(
        {"request_id": request_id, "submission_id": submission_id}
    )
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission not found",
        )

    payload = minio_client.download_file(sub["object_name"], user_email=HANDOFF_BUCKET)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Encrypted submission blob missing",
        )

    return StreamingResponse(
        io.BytesIO(payload),
        media_type="application/octet-stream",
        headers={"Cache-Control": "no-store"},
    )


@router.delete("/requests/{request_id}/submissions/{submission_id}")
async def delete_request_submission(
    request_id: str,
    submission_id: str,
    x_owner_token: Optional[str] = Header(default=None),
):
    """Owner-only permanent deletion of a received encrypted submission."""
    doc = _load_request_doc(request_id)
    _verify_owner_token(doc, x_owner_token)

    db = get_database()
    sub = db.handoff_submissions.find_one(
        {"request_id": request_id, "submission_id": submission_id}
    )
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission not found",
        )

    minio_client.delete_file(sub["object_name"], user_email=HANDOFF_BUCKET)
    db.handoff_submissions.delete_one(
        {"request_id": request_id, "submission_id": submission_id}
    )
    return {"success": True, "deleted": submission_id}
