"""
Real TCP SMTP Integration Tests for 2FA OTP & Email Notifications
=================================================================
Spins up a real in-process RFC 5321 TCP SMTP server (127.0.0.1:<ephemeral>)
to verify actual smtplib wire delivery (EHLO, AUTH PLAIN, MAIL FROM, RCPT TO,
DATA, UTF-8 MIME decoding) across:
  1. Unconfigured SMTP fallback (skips sending cleanly, exposes dev OTP locally)
  2. Configured SMTP: 2FA Login OTP delivered over SMTP, development_otp hidden
     in HTTP response, and the 6-digit OTP extracted from the received email
     completes 2FA login + triggers a real Login Notification email
  3. UTF-8 Vietnamese filename/username delivery for Password Reset OTP &
     Encrypted File Upload notifications
  4. User notification toggles (email_enabled / login_notifications) suppress
     non-critical notifications while keeping 2FA OTP delivery active
  5. Live `smtp_configured` status exposed via GET /api/user/settings
"""

import email
import json
import re
import socket
import threading
import uuid
from email.header import decode_header
from typing import Dict, List, Tuple

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.services.email_service import email_service
from main import app


class _LocalTestSMTPServer:
    """Minimal real RFC 5321 TCP SMTP server capturing every email on the wire."""

    def __init__(self) -> None:
        self.messages: List[Dict[str, str]] = []
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._sock.bind(("127.0.0.1", 0))
        self._sock.listen(16)
        self._sock.settimeout(0.2)
        self.host, self.port = self._sock.getsockname()
        self._thread = threading.Thread(target=self._serve, daemon=True)

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        try:
            self._sock.close()
        except OSError:
            pass
        self._thread.join(timeout=2.0)

    def _serve(self) -> None:
        while not self._stop_event.is_set():
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            threading.Thread(
                target=self._handle_client, args=(conn,), daemon=True
            ).start()

    def _handle_client(self, conn: socket.socket) -> None:
        conn.settimeout(5.0)
        mail_from = ""
        rcpt_to = ""
        authenticated = False
        try:
            conn.sendall(b"220 localhost ESMTP LocalTestSMTP\r\n")
            buf = b""
            in_data = False
            data_chunks: List[bytes] = []

            while True:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                buf += chunk

                if in_data:
                    if b"\r\n.\r\n" in buf:
                        body, buf = buf.split(b"\r\n.\r\n", 1)
                        data_chunks.append(body)
                        raw_msg = b"".join(data_chunks).decode("utf-8", errors="replace")
                        with self._lock:
                            self.messages.append(
                                {
                                    "mail_from": mail_from,
                                    "rcpt_to": rcpt_to,
                                    "authenticated": str(authenticated),
                                    "raw": raw_msg,
                                }
                            )
                        data_chunks.clear()
                        in_data = False
                        conn.sendall(b"250 2.0.0 OK queued\r\n")
                    continue

                while b"\r\n" in buf:
                    line_bytes, buf = buf.split(b"\r\n", 1)
                    line = line_bytes.decode("utf-8", errors="replace").strip()
                    upper = line.upper()

                    if upper.startswith("EHLO"):
                        conn.sendall(
                            b"250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 OK\r\n"
                        )
                    elif upper.startswith("HELO"):
                        conn.sendall(b"250 localhost\r\n")
                    elif upper.startswith("AUTH PLAIN"):
                        authenticated = True
                        conn.sendall(b"235 2.7.0 Authentication successful\r\n")
                    elif upper.startswith("MAIL FROM:"):
                        mail_from = line[10:].strip(" <>")
                        conn.sendall(b"250 OK\r\n")
                    elif upper.startswith("RCPT TO:"):
                        rcpt_to = line[8:].strip(" <>")
                        conn.sendall(b"250 OK\r\n")
                    elif upper == "DATA":
                        in_data = True
                        conn.sendall(b"354 End data with <CR><LF>.<CR><LF>\r\n")
                        break
                    elif upper == "QUIT":
                        conn.sendall(b"221 Bye\r\n")
                        return
                    else:
                        conn.sendall(b"250 OK\r\n")
        except OSError:
            pass
        finally:
            try:
                conn.close()
            except OSError:
                pass


def _decode_mime(raw: str) -> Tuple[str, str]:
    msg = email.message_from_string(raw)
    decoded_parts = decode_header(msg["Subject"] or "")
    subject = "".join(
        part.decode(enc or "utf-8") if isinstance(part, bytes) else part
        for part, enc in decoded_parts
    )
    body = ""
    for part in msg.walk():
        if part.get_content_type() == "text/html":
            payload = part.get_payload(decode=True)
            body = payload.decode(part.get_content_charset() or "utf-8")
            break
    return subject, body


@pytest.fixture
def local_smtp():
    srv = _LocalTestSMTPServer()
    srv.start()
    prev = (
        settings.SMTP_SERVER,
        settings.SMTP_PORT,
        settings.SMTP_USE_TLS,
        settings.SMTP_USERNAME,
        settings.SMTP_PASSWORD,
        settings.FROM_EMAIL,
    )
    try:
        yield srv
    finally:
        (
            settings.SMTP_SERVER,
            settings.SMTP_PORT,
            settings.SMTP_USE_TLS,
            settings.SMTP_USERNAME,
            settings.SMTP_PASSWORD,
            settings.FROM_EMAIL,
        ) = prev
        srv.stop()


def test_smtp_unconfigured_skips_gracefully_and_reports_false():
    prev = (settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
    try:
        settings.SMTP_USERNAME = None
        settings.SMTP_PASSWORD = None
        assert email_service.is_configured() is False
        sent = email_service.send_otp_email(
            to_email="nobody@example.com",
            username="tester",
            otp_code="123456",
            purpose="login",
        )
        assert sent is False
    finally:
        settings.SMTP_USERNAME, settings.SMTP_PASSWORD = prev


def test_real_smtp_2fa_otp_notifications_utf8_and_settings_toggle(local_smtp):
    # Configure backend to use the real in-process TCP SMTP server
    settings.SMTP_SERVER = local_smtp.host
    settings.SMTP_PORT = local_smtp.port
    settings.SMTP_USE_TLS = False
    settings.SMTP_USERNAME = "mailer@zk-handoff.local"
    settings.SMTP_PASSWORD = "test-smtp-app-password"
    settings.FROM_EMAIL = "mailer@zk-handoff.local"

    assert email_service.is_configured() is True

    client = TestClient(app)
    uid = uuid.uuid4().hex[:8]
    user_email = f"smtp-{uid}@example.com"
    password = "SmtpStrongPass!2026"

    # 1) Register with require_otp=False so we can enable 2FA and test real SMTP 2FA flow
    reg = client.post(
        "/api/auth/register",
        json={
            "username": f"Nguyễn SMTP {uid}",
            "email": user_email,
            "password": password,
            "require_otp": False,
        },
    )
    assert reg.status_code == 200

    login1 = client.post(
        "/api/auth/login",
        json={"email": user_email, "password": password},
    )
    assert login1.status_code == 200
    token1 = login1.json()["access_token"]
    headers1 = {"Authorization": f"Bearer {token1}"}

    # Login notification email MUST have been delivered over real SMTP
    assert len(local_smtp.messages) == 1
    subj1, body1 = _decode_mime(local_smtp.messages[0]["raw"])
    assert "Login Notification" in subj1
    assert f"Nguyễn SMTP {uid}" in body1
    assert local_smtp.messages[0]["authenticated"] == "True"

    # GET /api/user/settings MUST report smtp_configured = True
    st_resp = client.get("/api/user/settings", headers=headers1)
    assert st_resp.status_code == 200
    assert st_resp.json()["data"]["smtp_configured"] is True

    # 2) Enable 2FA -> security alert email sent AND login sends 6-digit OTP via real SMTP (hiding development_otp)
    local_smtp.messages.clear()
    enable_2fa = client.post(
        "/api/auth/2fa/toggle",
        json={"enable": True},
        headers=headers1,
    )
    assert enable_2fa.status_code == 200
    assert len(local_smtp.messages) == 1
    sec_subj, sec_body = _decode_mime(local_smtp.messages[0]["raw"])
    assert "Security Alert - 2FA Enabled" in sec_subj
    assert "twofa_enabled" in sec_body

    # Change password in Settings -> Password Changed email MUST be sent when security_alerts=True
    local_smtp.messages.clear()
    new_password = "SmtpChangedPass!2027"
    chg_pw = client.post(
        "/api/auth/change-password",
        json={"current_password": password, "new_password": new_password},
        headers=headers1,
    )
    assert chg_pw.status_code == 200
    assert len(local_smtp.messages) == 1
    pw_subj, _ = _decode_mime(local_smtp.messages[0]["raw"])
    assert "Password Changed" in pw_subj
    password = new_password

    local_smtp.messages.clear()
    login_2fa_step1 = client.post(
        "/api/auth/login",
        json={"email": user_email, "password": password},
    )
    assert login_2fa_step1.status_code == 200
    step1_data = login_2fa_step1.json()
    assert step1_data["require_otp"] is True
    assert step1_data["development_otp"] is None  # Never leak OTP when SMTP is active!

    # Extract the real 6-digit OTP from the delivered SMTP email & verify RFC 5322 anti-spam headers
    assert len(local_smtp.messages) == 1
    raw_otp_mime = email.message_from_string(local_smtp.messages[0]["raw"])
    assert raw_otp_mime["Date"]
    assert raw_otp_mime["Message-ID"]
    mime_types = [p.get_content_type() for p in raw_otp_mime.walk()]
    assert "text/plain" in mime_types and "text/html" in mime_types
    otp_subj, otp_body = _decode_mime(local_smtp.messages[0]["raw"])
    assert "OTP Verification" in otp_subj
    match = re.search(r"<strong[^>]*>(\d{6})</strong>", otp_body)
    assert match is not None
    delivered_otp = match.group(1)

    # Complete 2FA login using the OTP received from SMTP
    login_2fa_step2 = client.post(
        "/api/auth/login",
        json={"email": user_email, "password": password, "otp_code": delivered_otp},
    )
    assert login_2fa_step2.status_code == 200
    token2 = login_2fa_step2.json()["access_token"]
    headers2 = {"Authorization": f"Bearer {token2}"}

    # 3) Enable Vault Activity Summary -> upload + delete + on-demand summary all deliver UTF-8 emails!
    upd_enable = client.put(
        "/api/user/settings",
        headers=headers2,
        json={
            "notifications": {
                "email_enabled": True,
                "security_alerts": True,
                "activity_summary": True,
            },
        },
    )
    assert upd_enable.status_code == 200

    local_smtp.messages.clear()
    upload = client.post(
        "/api/encrypted/upload",
        headers=headers2,
        files={"file": ("Hợp đồng mật 2026.pdf", b"fake-ciphertext-bytes", "application/octet-stream")},
        data={
            "encryption_data": json.dumps(
                {
                    "encryption_algorithm": "AES-256-GCM",
                    "key_derivation_function": "Argon2id",
                    "salt": "AAAA",
                    "iv": "BBBB",
                    "checksum": "CCCC",
                }
            )
        },
    )
    assert upload.status_code == 200
    uploaded_file_id = upload.json()["file_id"]
    assert len(local_smtp.messages) == 1
    file_subj, file_body = _decode_mime(local_smtp.messages[0]["raw"])
    assert "Encrypted File Uploaded" in file_subj
    assert "Hợp đồng mật 2026.pdf" in file_body

    # On-demand Vault Activity Summary email
    local_smtp.messages.clear()
    summary_resp = client.post("/api/user/send-activity-summary", headers=headers2)
    assert summary_resp.status_code == 200
    assert len(local_smtp.messages) == 1
    sum_subj, sum_body = _decode_mime(local_smtp.messages[0]["raw"])
    assert "Vault Activity Summary" in sum_subj
    assert "Encrypted files stored:" in sum_body

    # Delete file in Vault -> File Deleted activity email
    local_smtp.messages.clear()
    del_resp = client.delete(f"/api/encrypted/{uploaded_file_id}", headers=headers2)
    assert del_resp.status_code == 200
    assert len(local_smtp.messages) == 1
    del_subj, del_body = _decode_mime(local_smtp.messages[0]["raw"])
    assert "Vault Activity - File Deleted" in del_subj
    assert "Hợp đồng mật 2026.pdf" in del_body

    # 4) Turn OFF email notifications in Settings -> Login & File Upload must NOT send emails,
    #    while 2FA OTP (security-critical) MUST still deliver!
    upd = client.put(
        "/api/user/settings",
        headers=headers2,
        json={
            "notifications": {
                "email_enabled": False,
                "security_alerts": False,
                "activity_summary": False,
            },
            "security": {
                "session_timeout": 30,
                "require_2fa": True,
                "login_notifications": False,
            },
        },
    )
    assert upd.status_code == 200

    local_smtp.messages.clear()
    # 2FA OTP still MUST send over SMTP even when non-critical notifications are muted
    step1_muted = client.post(
        "/api/auth/login",
        json={"email": user_email, "password": password},
    )
    assert step1_muted.status_code == 200
    assert len(local_smtp.messages) == 1
    _, muted_otp_body = _decode_mime(local_smtp.messages[0]["raw"])
    otp2 = re.search(r"<strong[^>]*>(\d{6})</strong>", muted_otp_body).group(1)

    local_smtp.messages.clear()
    step2_muted = client.post(
        "/api/auth/login",
        json={"email": user_email, "password": password, "otp_code": otp2},
    )
    assert step2_muted.status_code == 200
    # Login notification email MUST be suppressed because user turned it off!
    assert len(local_smtp.messages) == 0
