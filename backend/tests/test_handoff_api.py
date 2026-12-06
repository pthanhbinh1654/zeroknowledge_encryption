"""
Integration Tests for Zero-Knowledge Handoff API (/api/handoff)
===============================================================
Covers:
1. One-time self-destructing drop lifecycle (create -> inspect meta -> claim -> 410 Gone burned)
2. Post-Quantum Secure Receive Link / Dropzone lifecycle (create request with ML-KEM-1024
   public key -> anonymous submit -> owner token auth check -> download -> delete)
"""

from __future__ import annotations

import base64
import json


def test_one_time_drop_burns_immediately_after_claim(client):
    ciphertext = b"opaque-aes256gcm-secret-payload"
    meta = {
        "filename": ".env.production",
        "content_type": "text/plain",
        "is_text": True,
        "original_size": 42,
        "iv": base64.b64encode(b"123456789012").decode(),
        "auth_tag": base64.b64encode(b"1234567890123456").decode(),
        "has_pin": False,
        "max_downloads": 1,
        "ttl_hours": 24,
    }

    created = client.post(
        "/api/handoff/drops",
        files={"file": ("drop.bin", ciphertext, "application/octet-stream")},
        data={"metadata_json": json.dumps(meta)},
    )
    assert created.status_code == 200, created.text
    drop_id = created.json()["drop_id"]

    # Recipient inspects metadata before claiming (does NOT burn drop)
    info = client.get(f"/api/handoff/drops/{drop_id}/meta")
    assert info.status_code == 200
    assert info.json()["filename"] == ".env.production"
    assert info.json()["downloads_remaining"] == 1

    # Recipient claims encrypted bytes -> drop burns immediately
    claim = client.post(f"/api/handoff/drops/{drop_id}/claim")
    assert claim.status_code == 200
    assert claim.content == ciphertext
    assert claim.headers["x-drop-burned"] == "true"

    # Subsequent metadata or claim requests MUST return 410 Gone
    assert client.get(f"/api/handoff/drops/{drop_id}/meta").status_code == 410
    assert client.post(f"/api/handoff/drops/{drop_id}/claim").status_code == 410


def test_pqc_receive_dropzone_and_owner_isolation(client):
    fake_mlkem_pub = base64.b64encode(b"K" * 1568).decode()

    req = client.post(
        "/api/handoff/requests",
        json={
            "title": "Submit ID Card & Signed Contract",
            "description": "Encrypted automatically in your browser before upload.",
            "kem_algorithm": "Kyber1024",
            "public_key_b64": fake_mlkem_pub,
            "ttl_hours": 48,
            "max_files": 3,
        },
    )
    assert req.status_code == 200, req.text
    request_id = req.json()["request_id"]
    owner_token = req.json()["owner_token"]

    # Public sender views request & fetches owner's ML-KEM-1024 public key
    pub = client.get(f"/api/handoff/requests/{request_id}")
    assert pub.status_code == 200
    assert pub.json()["kem_algorithm"] == "Kyber1024"
    assert pub.json()["public_key_b64"] == fake_mlkem_pub
    assert pub.json()["remaining_slots"] == 3

    # Anonymous sender uploads hybrid-encrypted file
    enc_payload = b"mlkem1024-encrypted-id-card-bytes"
    sub_meta = {
        "version": "1.0.0",
        "filename": "id_card.pdf",
        "originalSize": 1024,
        "algorithm": "AES-256-GCM",
        "keyDerivation": "Argon2id",
        "useKeyWrap": True,
        "keyWrapAlgorithm": "Kyber1024",
        "wrappedKey": base64.b64encode(b"W" * 1628).decode(),
        "iv": base64.b64encode(b"123456789012").decode(),
        "authTag": base64.b64encode(b"1234567890123456").decode(),
        "checksum": "a" * 64,
    }
    sub = client.post(
        f"/api/handoff/requests/{request_id}/submit",
        files={"file": ("id_card.pdf.enc", enc_payload, "application/octet-stream")},
        data={
            "metadata_json": json.dumps(sub_meta),
            "sender_note": "From Alice — HR onboarding",
        },
    )
    assert sub.status_code == 200, sub.text
    submission_id = sub.json()["submission_id"]

    # Unauthorized viewer MUST be blocked from listing or downloading submissions
    assert client.get(f"/api/handoff/requests/{request_id}/submissions").status_code == 403
    assert (
        client.get(
            f"/api/handoff/requests/{request_id}/submissions",
            headers={"X-Owner-Token": "wrong-token"},
        ).status_code
        == 403
    )

    # Owner lists, downloads, and deletes submission
    inbox = client.get(
        f"/api/handoff/requests/{request_id}/submissions",
        headers={"X-Owner-Token": owner_token},
    )
    assert inbox.status_code == 200
    assert len(inbox.json()["submissions"]) == 1
    assert inbox.json()["submissions"][0]["sender_note"] == "From Alice — HR onboarding"

    dl = client.get(
        f"/api/handoff/requests/{request_id}/submissions/{submission_id}/download",
        headers={"X-Owner-Token": owner_token},
    )
    assert dl.status_code == 200
    assert dl.content == enc_payload

    rm = client.delete(
        f"/api/handoff/requests/{request_id}/submissions/{submission_id}",
        headers={"X-Owner-Token": owner_token},
    )
    assert rm.status_code == 200
    assert (
        client.get(
            f"/api/handoff/requests/{request_id}/submissions/{submission_id}/download",
            headers={"X-Owner-Token": owner_token},
        ).status_code
        == 404
    )
