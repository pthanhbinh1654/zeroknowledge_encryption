/**
 * Single Source of Truth for all client-side & self-hosted upload/packaging limits.
 * Every page and validator MUST import from here so UI text and guards never drift.
 */
export const APP_LIMITS = {
  /** Max encrypted payload accepted by self-hosted Vault, Send Secret, and Receive Dropzone */
  SERVER_UPLOAD_MB: 100,
  SERVER_UPLOAD_BYTES: 100 * 1024 * 1024,

  /** Max text characters for Send Secret text drops */
  SECRET_TEXT_MAX_CHARS: 500_000,

  /** Standalone .locked.html limits (Base64 embedded in single HTML file) */
  OFFLINE_HTML_RECOMMENDED_MB: 25,
  OFFLINE_HTML_RECOMMENDED_BYTES: 25 * 1024 * 1024,
  OFFLINE_HTML_MAX_MB: 50,
  OFFLINE_HTML_MAX_BYTES: 50 * 1024 * 1024,

  /** Max local-only .zkenc browser encryption size */
  LOCAL_ENCRYPT_MAX_MB: 500,
  LOCAL_ENCRYPT_MAX_BYTES: 500 * 1024 * 1024,
} as const;
