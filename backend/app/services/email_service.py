"""
Email Service
=============
SMTP email service for Zero Knowledge Encryption System with HTML escaping,
timeout protection, and graceful fallback when SMTP credentials are unset.
"""

import html
import logging
import re
import smtplib
import ssl
from datetime import datetime, timezone
from email.header import Header
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr, formatdate, make_msgid
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

_PLACEHOLDER_VALUES = {"", "<CHANGE_ME>", "changeme"}


class EmailService:
    """SMTP email service — credentials loaded dynamically from settings."""

    def _cfg(self) -> Dict[str, Any]:
        from app.core.config import settings

        username = (settings.SMTP_USERNAME or "").strip()
        password = (settings.SMTP_PASSWORD or "").strip()
        return {
            "server": (settings.SMTP_SERVER or "").strip(),
            "port": int(settings.SMTP_PORT or 587),
            "use_tls": bool(getattr(settings, "SMTP_USE_TLS", True)),
            "username": username,
            "password": password,
            "from_email": (settings.FROM_EMAIL or username or "").strip(),
            "from_name": (settings.FROM_NAME or "Zero-Knowledge Encryption System").strip(),
        }

    def is_configured(self) -> bool:
        """Return True only when real SMTP credentials are configured."""
        cfg = self._cfg()
        return (
            bool(cfg["server"])
            and cfg["username"] not in _PLACEHOLDER_VALUES
            and cfg["password"] not in _PLACEHOLDER_VALUES
        )

    def should_send_notification(
        self, user: Optional[Dict[str, Any]], category: str
    ) -> bool:
        """Respect the 3 independent notification toggles saved in Settings."""
        if not user:
            return True
        user_settings = user.get("settings") or {}
        notif = user_settings.get("notifications") or {}
        sec = user_settings.get("security") or {}

        if category == "login":
            return (
                notif.get("email_enabled", True) is not False
                and sec.get("login_notifications", True) is not False
            )
        if category == "security":
            return notif.get("security_alerts", True) is not False
        if category in ("file_activity", "activity_summary"):
            return notif.get("activity_summary", False) is True
        return notif.get("email_enabled", True) is not False

    def _html_to_plain(self, html_content: str) -> str:
        """Generate a clean plain-text fallback from HTML (avoids MIME_HTML_ONLY spam flags)."""
        text = re.sub(r"(?i)<br\s*/?>", "\n", html_content)
        text = re.sub(r"(?i)</(p|div|h1|h2|h3|li|tr)>", "\n", text)
        text = re.sub(r"(?i)<li[^>]*>", "- ", text)
        text = re.sub(r"<[^>]+>", "", text)
        text = html.unescape(text)
        lines = [line.strip() for line in text.splitlines()]
        return "\n".join(line for line in lines if line)

    def _wrap_html(self, title: str, body_inner: str) -> str:
        safe_title = html.escape(title)
        return (
            "<!DOCTYPE html>"
            '<html lang="vi">'
            "<head>"
            '<meta charset="utf-8" />'
            '<meta name="viewport" content="width=device-width, initial-scale=1.0" />'
            f"<title>{safe_title}</title>"
            "</head>"
            '<body style="margin:0;padding:24px;background:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.55;">'
            '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">'
            f"{body_inner}"
            '<hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 12px;" />'
            '<p style="margin:0;font-size:12px;color:#64748b;">ZK-PQC Handoff · Zero-Knowledge Encryption</p>'
            "</div></body></html>"
        )

    def send_otp_email(
        self,
        to_email: str,
        username: str,
        otp_code: str,
        purpose: str = "verification",
    ) -> bool:
        """Send OTP email."""
        from app.core.config import settings

        purpose_labels = {
            "registration": "Account Verification",
            "login": "2FA Sign-In",
            "password_reset": "Password Reset",
            "verification": "Verification",
        }
        label = purpose_labels.get(purpose, purpose)
        safe_user = html.escape(username or "")
        safe_otp = html.escape(otp_code)
        safe_label = html.escape(label)
        subject = f"OTP Verification ({safe_label}) — {safe_otp}"
        body_inner = (
            f'<h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">{safe_label} Code</h2>'
            f"<p>Hello {safe_user},</p>"
            f'<p>Your 6-digit verification code is: <strong style="font-size:22px;letter-spacing:3px;color:#2563eb;">{safe_otp}</strong></p>'
            f"<p>This code expires in {settings.OTP_EXPIRE_MINUTES} minutes.</p>"
            '<p style="color:#64748b;font-size:13px;">If you did not request this code, you can safely ignore this email.</p>'
        )
        plain = (
            f"Hello {username or ''},\n\n"
            f"Your {label} verification code is: {otp_code}\n"
            f"This code expires in {settings.OTP_EXPIRE_MINUTES} minutes.\n\n"
            "If you did not request this code, you can safely ignore this email."
        )
        return self._send_email(
            to_email, subject, self._wrap_html(subject, body_inner), plain_content=plain
        )

    def send_welcome_email(self, to_email: str, username: str) -> bool:
        """Send welcome email."""
        safe_user = html.escape(username or "")
        subject = "Welcome to Zero Knowledge Encryption System"
        html_content = f"""
        <html>
        <body>
            <h2>Welcome {safe_user}!</h2>
            <p>Your account has been successfully created.</p>
            <p>You can now start encrypting your files securely.</p>
        </body>
        </html>
        """
        return self._send_email(to_email, subject, html_content)

    def send_login_notification(
        self,
        to_email: str,
        username: str,
        ip_address: str,
        user_agent: str,
        login_time: datetime,
    ) -> bool:
        """Send login notification."""
        safe_user = html.escape(username or "")
        safe_ip = html.escape(ip_address or "unknown")
        safe_ua = html.escape((user_agent or "")[:100])
        subject = "Login Notification - Zero Knowledge Encryption"
        body_inner = (
            '<h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Login Notification</h2>'
            f"<p>Hello {safe_user},</p>"
            "<p>We detected a sign-in to your account:</p>"
            "<ul>"
            f"<li><strong>Time:</strong> {login_time.strftime('%Y-%m-%d %H:%M:%S')} UTC</li>"
            f"<li><strong>IP Address:</strong> {safe_ip}</li>"
            f"<li><strong>Device:</strong> {safe_ua}</li>"
            "</ul>"
            '<p style="color:#64748b;font-size:13px;">If this was not you, please change your password immediately.</p>'
        )
        return self._send_email(to_email, subject, self._wrap_html(subject, body_inner))

    def send_password_change_notification(
        self, to_email: str, username: str, change_time: datetime
    ) -> bool:
        """Send password change notification."""
        safe_user = html.escape(username or "")
        subject = "Password Changed - Zero Knowledge Encryption"
        body_inner = (
            '<h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Password Changed</h2>'
            f"<p>Hello {safe_user},</p>"
            f"<p>Your account password was changed at <strong>{change_time.strftime('%Y-%m-%d %H:%M:%S')} UTC</strong>.</p>"
            '<p style="color:#64748b;font-size:13px;">If you did not make this change, reset your password immediately.</p>'
        )
        return self._send_email(to_email, subject, self._wrap_html(subject, body_inner))

    def send_security_alert(
        self,
        to_email: str,
        username: str,
        alert_type: str,
        details: Dict[str, Any],
        timestamp: datetime,
    ) -> bool:
        """Send security alert."""
        safe_user = html.escape(username or "")
        safe_alert = html.escape(alert_type)
        safe_details = html.escape(str(details))
        subject = f"Security Alert - {safe_alert}"
        body_inner = (
            f'<h2 style="margin:0 0 12px;font-size:18px;color:#b45309;">Security Alert: {safe_alert}</h2>'
            f"<p>Hello {safe_user},</p>"
            "<p>A security change or event occurred on your account:</p>"
            "<ul>"
            f"<li><strong>Event:</strong> {safe_alert}</li>"
            f"<li><strong>Time:</strong> {timestamp.strftime('%Y-%m-%d %H:%M:%S')} UTC</li>"
            f"<li><strong>Details:</strong> {safe_details}</li>"
            "</ul>"
        )
        return self._send_email(to_email, subject, self._wrap_html(subject, body_inner))

    def send_file_activity_notification(
        self,
        to_email: str,
        username: str,
        activity_type: str,
        filename: str,
        timestamp: datetime,
    ) -> bool:
        """Send file activity notification."""
        if not to_email:
            return False
        safe_user = html.escape(username or "")
        safe_act = html.escape(activity_type)
        safe_file = html.escape(filename or "unknown")
        subject = f"Vault Activity - {safe_act}"
        body_inner = (
            f'<h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Vault Activity: {safe_act}</h2>'
            f"<p>Hello {safe_user},</p>"
            "<ul>"
            f"<li><strong>Activity:</strong> {safe_act}</li>"
            f"<li><strong>File:</strong> {safe_file}</li>"
            f"<li><strong>Time:</strong> {timestamp.strftime('%Y-%m-%d %H:%M:%S')} UTC</li>"
            "</ul>"
        )
        return self._send_email(to_email, subject, self._wrap_html(subject, body_inner))

    def send_file_encrypted_notification(
        self,
        to_email: str,
        username: str,
        filename: str,
        file_size: str,
        algorithm: str,
        file_id: str,
    ) -> bool:
        """Send notification when an encrypted file is uploaded."""
        if not to_email:
            return False
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        safe_user = html.escape(username or "")
        safe_file = html.escape(filename or "unknown")
        safe_size = html.escape(file_size)
        safe_algo = html.escape(algorithm)
        safe_id = html.escape(str(file_id or ""))
        subject = "Encrypted File Uploaded - Zero Knowledge Encryption"
        body_inner = (
            '<h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Encrypted File Stored</h2>'
            f"<p>Hello {safe_user},</p>"
            "<ul>"
            f"<li><strong>File:</strong> {safe_file}</li>"
            f"<li><strong>Size:</strong> {safe_size}</li>"
            f"<li><strong>Algorithm:</strong> {safe_algo}</li>"
            f"<li><strong>File ID:</strong> {safe_id}</li>"
            f"<li><strong>Time:</strong> {now.strftime('%Y-%m-%d %H:%M:%S')} UTC</li>"
            "</ul>"
        )
        return self._send_email(to_email, subject, self._wrap_html(subject, body_inner))

    def send_vault_activity_summary(
        self,
        to_email: str,
        username: str,
        total_files: int,
        total_size_bytes: int,
        encryption_count: int,
        decryption_count: int,
    ) -> bool:
        """Send an on-demand summary of Vault storage and activity."""
        if not to_email:
            return False
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        safe_user = html.escape(username or "")
        size_mb = round(total_size_bytes / (1024 * 1024), 2)
        subject = "Vault Activity Summary - Zero Knowledge Encryption"
        body_inner = (
            '<h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Vault Activity Summary</h2>'
            f"<p>Hello {safe_user},</p>"
            "<p>Here is the latest summary of your Zero-Knowledge Vault:</p>"
            "<ul>"
            f"<li><strong>Encrypted files stored:</strong> {int(total_files)}</li>"
            f"<li><strong>Total ciphertext size:</strong> {size_mb} MB</li>"
            f"<li><strong>Total encryptions:</strong> {int(encryption_count)}</li>"
            f"<li><strong>Total decryptions:</strong> {int(decryption_count)}</li>"
            f"<li><strong>Generated at:</strong> {now.strftime('%Y-%m-%d %H:%M:%S')} UTC</li>"
            "</ul>"
        )
        return self._send_email(to_email, subject, self._wrap_html(subject, body_inner))

    def _send_email(
        self,
        to_email: str,
        subject: str,
        html_content: str,
        plain_content: Optional[str] = None,
    ) -> bool:
        """Send RFC-5322 compliant UTF-8 multipart (plain + HTML) email via SMTP."""
        if not to_email or not self.is_configured():
            logger.debug(
                "SMTP credentials not configured; skipping outbound email delivery"
            )
            return False
        cfg = self._cfg()
        try:
            sender_domain = (
                cfg["from_email"].split("@", 1)[1]
                if "@" in cfg["from_email"]
                else "localhost"
            )
            message = MIMEMultipart("alternative")
            message["Subject"] = Header(subject, "utf-8")
            message["From"] = formataddr(
                (str(Header(cfg["from_name"], "utf-8")), cfg["from_email"])
            )
            message["To"] = to_email
            message["Reply-To"] = cfg["from_email"]
            message["Date"] = formatdate(localtime=True)
            message["Message-ID"] = make_msgid(domain=sender_domain)
            message["X-Auto-Response-Suppress"] = "OOF, AutoReply"

            plain_body = plain_content or self._html_to_plain(html_content)
            message.attach(MIMEText(plain_body, "plain", "utf-8"))
            message.attach(MIMEText(html_content, "html", "utf-8"))

            context = ssl.create_default_context()
            if cfg["port"] == 465 and cfg["use_tls"]:
                with smtplib.SMTP_SSL(
                    cfg["server"], cfg["port"], context=context, timeout=10
                ) as server:
                    server.login(cfg["username"], cfg["password"])
                    server.sendmail(cfg["from_email"], to_email, message.as_string())
            else:
                with smtplib.SMTP(cfg["server"], cfg["port"], timeout=10) as server:
                    server.ehlo()
                    if cfg["use_tls"]:
                        server.starttls(context=context)
                        server.ehlo()
                    server.login(cfg["username"], cfg["password"])
                    server.sendmail(cfg["from_email"], to_email, message.as_string())

            logger.info(f"Email sent successfully to {to_email}")
            return True
        except Exception as e:
            logger.error(f"Error sending email: {e}")
            return False

    def is_enabled(self) -> bool:
        return self.is_configured()

    def validate_email_address(self, email: str) -> bool:
        pattern = r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$"
        return bool(re.match(pattern, email))


email_service = EmailService()
