"""Comprehensive API, security, and edge-case tests for Zero-Knowledge Backend."""

import io
import json
from typing import Dict, Tuple

from fastapi.testclient import TestClient


def _register_and_verify(
    client: TestClient,
    username: str = "alice",
    email: str = "alice@example.com",
    password: str = "StrongPass!123",
) -> Tuple[str, str, Dict]:
    """Register a user, verify email OTP, and return (access_token, refresh_token, user)."""
    reg_res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "email": email,
            "password": password,
            "require_otp": True,
        },
    )
    assert reg_res.status_code == 200, reg_res.text
    reg_body = reg_res.json()
    assert reg_body["success"] is True
    otp_code = reg_body["development_otp"]
    assert otp_code and len(otp_code) == 6

    ver_res = client.post(
        "/api/auth/verify-email",
        json={
            "email": email,
            "otp_code": otp_code,
            "purpose": "registration",
        },
    )
    assert ver_res.status_code == 200, ver_res.text
    ver_body = ver_res.json()
    return ver_body["access_token"], ver_body["refresh_token"], ver_body["user"]


class TestHealthAndCore:
    def test_root_and_health_endpoints(self, client: TestClient):
        root_res = client.get("/")
        assert root_res.status_code == 200
        data = root_res.json()
        assert data["zero_knowledge"]["enabled"] is True
        assert "no_private_keys" in data["zero_knowledge"]["principles"]

        health_res = client.get("/health")
        assert health_res.status_code == 200
        h = health_res.json()
        assert h["status"] == "healthy"
        assert h["services"]["mongodb"] is True
        assert h["services"]["minio"] is True
        assert h["minio"]["bucket"] is not None


class TestAuthenticationAndSecurityFixes:
    def test_registration_validation_and_duplicate_conflict(self, client: TestClient):
        # Password shorter than policy minimum -> 400
        short_pw = client.post(
            "/api/auth/register",
            json={
                "username": "bob",
                "email": "bob@example.com",
                "password": "short",
            },
        )
        assert short_pw.status_code == 400

        # Valid registration
        _register_and_verify(client, "bob", "bob@example.com", "ValidPass!123")

        # Duplicate email -> 409 with explicit message
        dup = client.post(
            "/api/auth/register",
            json={
                "username": "bob2",
                "email": "bob@example.com",
                "password": "ValidPass!123",
            },
        )
        assert dup.status_code == 409
        assert dup.json()["detail"]

    def test_2fa_otp_bypass_prevented_and_valid_otp_succeeds(self, client: TestClient):
        """Regression test: wrong OTP must NOT bypass 2FA login."""
        access_token, _, _ = _register_and_verify(client)

        # Enable 2FA and verify persistence
        toggle_res = client.post(
            "/api/auth/2fa/toggle",
            json={"enable": True},
            headers={"Authorization": f"Bearer {access_token}"},
        )
        assert toggle_res.status_code == 200

        me_res = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        assert me_res.status_code == 200
        assert me_res.json()["user"]["twofa_enabled"] is True

        # Step 1 login: triggers OTP challenge
        step1 = client.post(
            "/api/auth/login",
            json={"email": "alice@example.com", "password": "StrongPass!123"},
        )
        assert step1.status_code == 200
        step1_body = step1.json()
        assert step1_body["require_otp"] is True
        real_otp = step1_body["development_otp"]

        # Step 2 with WRONG OTP -> MUST return 401 (previously bypassed due to truthy dict!)
        wrong_otp = "000000" if real_otp != "000000" else "999999"
        bad_step2 = client.post(
            "/api/auth/login",
            json={
                "email": "alice@example.com",
                "password": "StrongPass!123",
                "otp_code": wrong_otp,
            },
        )
        assert bad_step2.status_code == 401

        # Step 2 with VALID OTP -> 200 with tokens
        good_step2 = client.post(
            "/api/auth/login",
            json={
                "email": "alice@example.com",
                "password": "StrongPass!123",
                "otp_code": real_otp,
            },
        )
        assert good_step2.status_code == 200
        assert good_step2.json()["success"] is True
        assert "access_token" in good_step2.json()

    def test_account_lockout_after_five_failed_logins(self, client: TestClient):
        _register_and_verify(client, "lockuser", "lock@example.com", "StrongPass!123")

        statuses = []
        for _ in range(5):
            res = client.post(
                "/api/auth/login",
                json={"email": "lock@example.com", "password": "WrongPassword!"},
            )
            statuses.append(res.status_code)

        assert statuses[:4] == [401, 401, 401, 401]
        assert statuses[4] == 429

        # Even with the right password immediately afterwards, account remains locked
        locked_attempt = client.post(
            "/api/auth/login",
            json={"email": "lock@example.com", "password": "StrongPass!123"},
        )
        assert locked_attempt.status_code == 429

    def test_unauthenticated_password_reset_blocked_and_verified_flow_works(
        self, client: TestClient
    ):
        """Regression test: /api/auth/reset-password must reject requests without OTP/reset_token."""
        _register_and_verify(client, "victim", "victim@example.com", "OriginalPass!1")

        # Attacker tries resetting password knowing only victim's email -> MUST fail with 401
        attack = client.post(
            "/api/auth/reset-password",
            json={
                "email": "victim@example.com",
                "new_password": "HackedPassword!99",
            },
        )
        assert attack.status_code == 401

        # Original password still works
        still_ok = client.post(
            "/api/auth/login",
            json={"email": "victim@example.com", "password": "OriginalPass!1"},
        )
        assert still_ok.status_code == 200
        assert still_ok.json()["success"] is True

        # Legitimate reset flow: request OTP -> verify OTP (get reset_token) -> reset password
        req_otp = client.post(
            "/api/auth/request-password-reset",
            json={"email": "victim@example.com", "purpose": "password_reset"},
        )
        assert req_otp.status_code == 200
        otp_code = req_otp.json()["development_otp"]

        ver_otp = client.post(
            "/api/auth/verify-password-reset-otp",
            json={
                "email": "victim@example.com",
                "otp_code": otp_code,
                "purpose": "password_reset",
            },
        )
        assert ver_otp.status_code == 200
        reset_token = ver_otp.json()["reset_token"]
        assert reset_token

        # Reset token MUST NOT be usable as a general Bearer access token
        abuse_reset_token = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {reset_token}"},
        )
        assert abuse_reset_token.status_code == 401

        # Legitimate reset with reset_token succeeds
        do_reset = client.post(
            "/api/auth/reset-password",
            json={
                "email": "victim@example.com",
                "new_password": "UpdatedPass!2026",
                "reset_token": reset_token,
            },
        )
        assert do_reset.status_code == 200

        # New password works
        new_login = client.post(
            "/api/auth/login",
            json={"email": "victim@example.com", "password": "UpdatedPass!2026"},
        )
        assert new_login.status_code == 200
        assert new_login.json()["success"] is True

    def test_refresh_token_cannot_be_used_as_access_token(self, client: TestClient):
        _, refresh_tok, _ = _register_and_verify(
            client, "tokuser", "tok@example.com", "StrongPass!123"
        )

        # Using refresh token directly on protected route must fail with 401
        res = client.get(
            "/api/user/me",
            headers={"Authorization": f"Bearer {refresh_tok}"},
        )
        assert res.status_code == 401

        # Refreshing properly returns a working access token
        ref_res = client.post(
            "/api/auth/refresh",
            json={"refresh_token": refresh_tok},
        )
        assert ref_res.status_code == 200
        new_access = ref_res.json()["access_token"]

        me_res = client.get(
            "/api/user/me",
            headers={"Authorization": f"Bearer {new_access}"},
        )
        assert me_res.status_code == 200
        assert me_res.json()["email"] == "tok@example.com"


class TestEncryptedFileZeroKnowledgeLifecycle:
    def test_upload_download_unicode_isolation_and_delete(
        self, client: TestClient, mock_env
    ):
        token_a, _, _ = _register_and_verify(
            client, "usera", "usera@example.com", "StrongPass!123"
        )
        token_b, _, _ = _register_and_verify(
            client, "userb", "userb@example.com", "StrongPass!123"
        )

        ciphertext = b"\xde\xad\xbe\xef" * 64
        enc_meta = {
            "encryption_algorithm": "AES-256-GCM",
            "key_derivation_function": "Argon2id",
            "salt": "c2FsdDEyMzQ1Njc4OTAxMjM0NTY=",
            "iv": "aXYxMjM0NTY3ODkwMTI=",
            "checksum": "a" * 64,
            "description": "Zero-knowledge test file",
            "tags": ["pqc", "zk"],
        }

        unicode_filename = "tài_liệu_bí_mật_🔐.pdf"
        up_res = client.post(
            "/api/encrypted/upload",
            files={
                "file": (
                    unicode_filename,
                    io.BytesIO(ciphertext),
                    "application/octet-stream",
                )
            },
            data={"encryption_data": json.dumps(enc_meta)},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert up_res.status_code == 200, up_res.text
        file_id = up_res.json()["file_id"]
        assert file_id

        # List & metadata for owner
        list_res = client.get(
            "/api/encrypted/list",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert list_res.status_code == 200
        assert list_res.json()["total"] == 1

        meta_res = client.get(
            f"/api/encrypted/metadata/{file_id}",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert meta_res.status_code == 200
        assert meta_res.json()["original_name"] == unicode_filename

        # Cross-user access denied (User B gets 404)
        forbidden_dl = client.get(
            f"/api/encrypted/download/{file_id}",
            headers={"Authorization": f"Bearer {token_b}"},
        )
        assert forbidden_dl.status_code == 404

        # Owner download succeeds from user-specific MinIO bucket even with Unicode filename
        dl_res = client.get(
            f"/api/encrypted/download/{file_id}",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert dl_res.status_code == 200
        assert dl_res.content == ciphertext
        parsed_header_meta = json.loads(dl_res.headers["x-file-metadata"])
        assert parsed_header_meta["filename"] == unicode_filename
        assert parsed_header_meta["salt"] == enc_meta["salt"]

        # Delete without request body (matches frontend FileService.deleteEncryptedFile)
        del_res = client.delete(
            f"/api/encrypted/delete-nonexistent",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert del_res.status_code == 404

        ok_del = client.delete(
            f"/api/encrypted/{file_id}",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert ok_del.status_code == 200
        assert ok_del.json()["success"] is True

        # Verify MinIO bucket is also cleaned up
        for objects in mock_env["minio"].buckets.values():
            assert len(objects) == 0


class TestUserActivityAnalyticsAndAuditSecurity:
    def test_user_stats_and_settings_endpoints(self, client: TestClient):
        token, _, _ = _register_and_verify(
            client, "profileu", "profile@example.com", "StrongPass!123"
        )
        headers = {"Authorization": f"Bearer {token}"}

        stats_res = client.get("/api/user/stats", headers=headers)
        assert stats_res.status_code == 200
        assert "file_stats" in stats_res.json()

        put_settings = client.put(
            "/api/user/settings",
            json={"preferences": {"theme": "light", "language": "vi"}},
            headers=headers,
        )
        assert put_settings.status_code == 200

        # Saving identical settings a second time must still succeed
        put_settings_again = client.put(
            "/api/user/settings",
            json={"preferences": {"theme": "light", "language": "vi"}},
            headers=headers,
        )
        assert put_settings_again.status_code == 200

    def test_activity_logging_and_crypto_metadata_endpoints(self, client: TestClient):
        token, _, _ = _register_and_verify(
            client, "actuser", "act@example.com", "StrongPass!123"
        )
        headers = {"Authorization": f"Bearer {token}"}

        log_res = client.post(
            "/api/activity/log",
            json={
                "activity_type": "encryption",
                "description": "Encrypted report.pdf",
                "status": "success",
                "file_name": "report.pdf",
                "file_size": 2048,
                "algorithm": "AES-256-GCM",
            },
            headers=headers,
        )
        assert log_res.status_code == 200

        list_res = client.get("/api/activity/list", headers=headers)
        assert list_res.status_code == 200
        assert list_res.json()["total"] == 1

        stats_res = client.get("/api/activity/stats", headers=headers)
        assert stats_res.status_code == 200
        assert stats_res.json()["total_activities"] == 1

        alg_res = client.get("/api/crypto/algorithms")
        assert alg_res.status_code == 200
        assert alg_res.json()["success"] is True

        kp_res = client.get("/api/crypto/generate-keypair/Kyber1024", headers=headers)
        assert kp_res.status_code == 200
        assert kp_res.json()["data"]["keypair_info"]["key_size"] == 1568

    def test_audit_log_regex_injection_and_csv_formula_sanitization(
        self, client: TestClient, mock_env
    ):
        token, _, user = _register_and_verify(
            client, "secuser", "sec@example.com", "StrongPass!123"
        )
        headers = {"Authorization": f"Bearer {token}"}

        # Insert a maliciously crafted event username/detail to test CSV formula neutralization
        from datetime import datetime, timezone

        mock_env["db"].security_events.insert_one(
            {
                "event_type": "login",
                "user_id": user["id"],
                "username": "=CMD|' /C calc'!A0",
                "ip_address": "127.0.0.1",
                "user_agent": "pytest",
                "timestamp": datetime.now(timezone.utc).replace(tzinfo=None),
                "details": {"note": "regex[unclosed("},
                "severity": "low",
                "status": "success",
            }
        )

        # Unbalanced regex characters in search query must NOT cause 500 or ReDoS
        audit_res = client.get(
            "/api/security/audit-logs",
            params={"search": "[unclosed((a+)+$"},
            headers=headers,
        )
        assert audit_res.status_code == 200

        # Export CSV must neutralize leading '=' formula injection and use RFC 5987 headers
        export_res = client.get("/api/security/audit-logs/export", headers=headers)
        assert export_res.status_code == 200
        assert "'=CMD|" in export_res.text
        cd = export_res.headers.get("content-disposition", "")
        assert 'attachment; filename="' in cd
        assert "filename*=UTF-8''" in cd

        # Dashboard & analytics endpoints
        dash_res = client.get("/api/dashboard/stats", headers=headers)
        assert dash_res.status_code == 200
        assert dash_res.json()["success"] is True

        file_ana = client.get("/api/dashboard/files/analytics", headers=headers)
        assert file_ana.status_code == 200

        trends = client.get("/api/dashboard/usage/trends", headers=headers)
        assert trends.status_code == 200

        adv = client.get("/api/analytics/advanced", headers=headers)
        assert adv.status_code == 200
        assert "overview" in adv.json()["data"]

    def test_auth_anti_enumeration(self, client: TestClient):
        """Login and password-reset endpoints must not leak whether an email exists."""
        unknown_login = client.post(
            "/api/auth/login",
            json={"email": "nonexistent-user@example.com", "password": "test-wrong-password-1"},
        )
        assert unknown_login.status_code == 401

        unknown_reset = client.post(
            "/api/auth/request-password-reset",
            json={"email": "nonexistent-user@example.com", "purpose": "password_reset"},
        )
        assert unknown_reset.status_code == 200
        body = unknown_reset.json()
        assert body["success"] is True
        assert body["development_otp"] is None
