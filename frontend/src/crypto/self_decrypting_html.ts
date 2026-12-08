/**
 * Self-Decrypting Standalone Offline Vault (.locked.html)
 * =======================================================
 * Packages any encrypted file (or ZIP folder) + a tiny zero-dependency
 * Web Crypto API unlock interface inside a single portable .html file.
 *
 * Anyone who receives the .locked.html file can double-click it in any modern
 * browser (even completely offline, 10 years from now, with no server) and
 * enter the password to verify integrity (SHA-256 + AES-256-GCM) and recover
 * the original file.
 */

import { bytesToHex, randomBytes } from '@noble/hashes/utils';
import { ZeroKnowledgeEncryption } from './zero_knowledge';

export interface SelfDecryptingHtmlOptions {
  filename: string;
  password: string;
  mimeType?: string;
  senderNote?: string;
  passwordHint?: string;
  iterations?: number;
  lang?: 'en' | 'vi';
}

export interface SelfDecryptingPayload {
  v: 1;
  filename: string;
  mimeType: string;
  originalSize: number;
  note: string;
  hint: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  salt: string;
  iv: string;
  sha256: string;
  ciphertext: string; // Base64(ciphertext || 16-byte GCM authTag)
  createdAt: string;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonForScriptTag(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export async function createSelfDecryptingHtml(
  data: Uint8Array,
  options: SelfDecryptingHtmlOptions
): Promise<{ html: string; filename: string; payload: SelfDecryptingPayload }> {
  if (!options.password || options.password.length < 4) {
    throw new Error('Password must be at least 4 characters');
  }

  const iterations = options.iterations ?? 200000;
  const salt = randomBytes(32);
  const iv = randomBytes(12);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(options.password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const [sealedBuf, digestBuf] = await Promise.all([
    crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      aesKey,
      toArrayBuffer(data)
    ),
    crypto.subtle.digest('SHA-256', toArrayBuffer(data)),
  ]);

  const payload: SelfDecryptingPayload = {
    v: 1,
    filename: options.filename || 'secret.bin',
    mimeType: options.mimeType || 'application/octet-stream',
    originalSize: data.byteLength,
    note: (options.senderNote || '').trim(),
    hint: (options.passwordHint || '').trim(),
    kdf: 'PBKDF2-SHA256',
    iterations,
    cipher: 'AES-256-GCM',
    salt: ZeroKnowledgeEncryption.arrayBufferToBase64(salt),
    iv: ZeroKnowledgeEncryption.arrayBufferToBase64(iv),
    sha256: bytesToHex(new Uint8Array(digestBuf)),
    ciphertext: ZeroKnowledgeEncryption.arrayBufferToBase64(new Uint8Array(sealedBuf)),
    createdAt: new Date().toISOString(),
  };

  const initLang: 'en' | 'vi' = options.lang === 'vi' ? 'vi' : 'en';
  const i18n = {
    en: {
      pageTitlePrefix: 'Locked File',
      badge: 'Offline Self-Decrypting Vault · 0 Server',
      sizeLabel: 'Size',
      noteLabel: 'Note from sender:',
      hintLabel: 'Hint:',
      pwLabel: 'Enter password to unlock',
      pwPlaceholder: 'Password',
      unlockBtn: 'Unlock File',
      dlBtn: 'Download Decrypted File',
      deriving: 'Deriving key & verifying integrity...',
      unlocked: 'Unlocked & verified! Click Download below to save the file.',
      wrongPw: 'Wrong password or corrupted file.',
      footer:
        'Decryption runs 100% offline in your browser using native Web Crypto API. No network requests are ever made.',
    },
    vi: {
      pageTitlePrefix: 'Tệp đã khóa',
      badge: 'Tệp Tự Giải Mã Ngoại Tuyến · 0 Server',
      sizeLabel: 'Kích thước',
      noteLabel: 'Lời nhắn từ người gửi:',
      hintLabel: 'Gợi ý:',
      pwLabel: 'Nhập mật khẩu để mở khóa',
      pwPlaceholder: 'Mật khẩu',
      unlockBtn: 'Mở khóa tệp',
      dlBtn: 'Tải tệp đã giải mã',
      deriving: 'Đang tạo khóa & xác minh toàn vẹn...',
      unlocked: 'Đã mở khóa & xác minh toàn vẹn! Nhấn nút Tải bên dưới để lưu tệp.',
      wrongPw: 'Sai mật khẩu hoặc tệp đã bị hỏng.',
      footer:
        'Giải mã chạy 100% ngoại tuyến ngay trên trình duyệt bằng Web Crypto API chuẩn. Không gửi bất kỳ dữ liệu nào lên mạng.',
    },
  };
  const activeCopy = i18n[initLang];

  const safeTitle = escapeHtml(payload.filename);
  const safeSize = escapeHtml(ZeroKnowledgeEncryption.formatFileSize(payload.originalSize));
  const safeNoteHtml = payload.note
    ? `<div class="note"><strong id="note-lbl">${escapeHtml(activeCopy.noteLabel)}</strong> ${escapeHtml(payload.note)}</div>`
    : '';
  const safeHintHtml = payload.hint
    ? `<div class="hint"><span id="hint-lbl">${escapeHtml(activeCopy.hintLabel)}</span> ${escapeHtml(payload.hint)}</div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="${initLang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';" />
  <title>${escapeHtml(activeCopy.pageTitlePrefix)} — ${safeTitle}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0f172a; color: #f8fafc; padding: 20px; }
    .card { width: 100%; max-width: 460px; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 28px; box-shadow: 0 20px 40px rgba(0,0,0,.35); }
    .top-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; }
    .badge { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: #34d399; background: rgba(16,185,129,.12); border: 1px solid rgba(16,185,129,.35); padding: 4px 10px; border-radius: 999px; }
    .lang-btn { width: auto; padding: 4px 9px; font-size: 11px; font-weight: 700; border-radius: 8px; background: #0f172a; color: #cbd5e1; border: 1px solid #475569; cursor: pointer; flex-shrink: 0; }
    .lang-btn:hover { background: #334155; color: #fff; }
    h1 { margin: 0 0 6px; font-size: 20px; word-break: break-word; }
    .meta { font-size: 13px; color: #94a3b8; margin-bottom: 16px; }
    .note { background: #0f172a; border: 1px solid #334155; border-radius: 10px; padding: 12px; font-size: 13px; color: #e2e8f0; margin-bottom: 16px; line-height: 1.5; }
    .hint { font-size: 12px; color: #fbbf24; margin-bottom: 12px; }
    label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
    input { width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid #475569; background: #0f172a; color: #fff; font-size: 14px; margin-bottom: 14px; }
    input:focus { outline: 2px solid #3b82f6; border-color: #3b82f6; }
    button { width: 100%; padding: 12px; border-radius: 10px; border: 0; background: #2563eb; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer; }
    button:hover { background: #1d4ed8; }
    button:disabled { opacity: .6; cursor: wait; }
    .status { margin-top: 14px; font-size: 13px; min-height: 20px; }
    .err { color: #f87171; }
    .ok { color: #34d399; }
    .dl-btn { display: none; margin-top: 12px; background: #059669; }
    .dl-btn:hover { background: #047857; }
    .foot { margin-top: 18px; padding-top: 14px; border-top: 1px solid #334155; font-size: 11px; color: #64748b; line-height: 1.5; }
  </style>
</head>
<body>
  <main class="card">
    <div class="top-bar">
      <div id="badge-el" class="badge">${escapeHtml(activeCopy.badge)}</div>
      <button id="lang-btn" type="button" class="lang-btn">${initLang === 'vi' ? 'EN' : 'VI'}</button>
    </div>
    <h1>${safeTitle}</h1>
    <div id="meta-el" class="meta">${escapeHtml(activeCopy.sizeLabel)}: ${safeSize} · AES-256-GCM · PBKDF2-SHA256</div>
    ${safeNoteHtml}
    <form id="unlock-form">
      <label id="pw-lbl" for="pw">${escapeHtml(activeCopy.pwLabel)}</label>
      <input id="pw" type="password" autocomplete="current-password" placeholder="${escapeHtml(activeCopy.pwPlaceholder)}" required />
      ${safeHintHtml}
      <button id="btn" type="submit">${escapeHtml(activeCopy.unlockBtn)}</button>
    </form>
    <div id="status" class="status" role="status"></div>
    <button id="dl-btn" type="button" class="dl-btn">${escapeHtml(activeCopy.dlBtn)}</button>
    <div id="foot-el" class="foot">
      ${escapeHtml(activeCopy.footer)}
    </div>
  </main>

  <script id="zk-vault-payload" type="application/json">${escapeJsonForScriptTag(payload)}</script>
  <script>
    (function () {
      const payload = JSON.parse(document.getElementById('zk-vault-payload').textContent);
      const copyMap = ${escapeJsonForScriptTag(i18n)};
      const sizeText = ${escapeJsonForScriptTag(ZeroKnowledgeEncryption.formatFileSize(payload.originalSize))};
      let currentLang = ${escapeJsonForScriptTag(initLang)};
      let statusState = 'idle';

      const form = document.getElementById('unlock-form');
      const pwInput = document.getElementById('pw');
      const btn = document.getElementById('btn');
      const statusEl = document.getElementById('status');
      const dlBtn = document.getElementById('dl-btn');
      const langBtn = document.getElementById('lang-btn');
      let unlockedBlob = null;

      function applyLang(nextLang) {
        currentLang = nextLang;
        const c = copyMap[currentLang];
        document.documentElement.lang = currentLang;
        document.title = c.pageTitlePrefix + ' — ' + payload.filename;
        document.getElementById('badge-el').textContent = c.badge;
        document.getElementById('meta-el').textContent = c.sizeLabel + ': ' + sizeText + ' · AES-256-GCM · PBKDF2-SHA256';
        document.getElementById('pw-lbl').textContent = c.pwLabel;
        pwInput.placeholder = c.pwPlaceholder;
        btn.textContent = c.unlockBtn;
        dlBtn.textContent = c.dlBtn;
        document.getElementById('foot-el').textContent = c.footer;
        langBtn.textContent = currentLang === 'vi' ? 'EN' : 'VI';
        const noteLbl = document.getElementById('note-lbl');
        if (noteLbl) noteLbl.textContent = c.noteLabel;
        const hintLbl = document.getElementById('hint-lbl');
        if (hintLbl) hintLbl.textContent = c.hintLabel;
        if (statusState === 'deriving') statusEl.textContent = c.deriving;
        else if (statusState === 'unlocked') statusEl.textContent = c.unlocked;
        else if (statusState === 'wrongPw') statusEl.textContent = c.wrongPw;
      }

      langBtn.addEventListener('click', function () {
        applyLang(currentLang === 'vi' ? 'en' : 'vi');
      });

      dlBtn.addEventListener('click', function () {
        if (!unlockedBlob) return;
        const url = URL.createObjectURL(unlockedBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = payload.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      });

      function b64ToBytes(b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
      }

      function bufToHex(buf) {
        return Array.from(new Uint8Array(buf)).map(function (b) {
          return b.toString(16).padStart(2, '0');
        }).join('');
      }

      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        const password = pwInput.value;
        if (!password) return;
        btn.disabled = true;
        statusState = 'deriving';
        statusEl.className = 'status';
        statusEl.textContent = copyMap[currentLang].deriving;

        try {
          const salt = b64ToBytes(payload.salt);
          const iv = b64ToBytes(payload.iv);
          const sealed = b64ToBytes(payload.ciphertext);

          const keyMaterial = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(password),
            'PBKDF2',
            false,
            ['deriveKey']
          );
          const aesKey = await crypto.subtle.deriveKey(
            { name: 'PBKDF2', salt: salt, iterations: payload.iterations, hash: 'SHA-256' },
            keyMaterial,
            { name: 'AES-GCM', length: 256 },
            false,
            ['decrypt']
          );
          const plainBuf = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: iv },
            aesKey,
            sealed
          );
          const actualHash = bufToHex(await crypto.subtle.digest('SHA-256', plainBuf));
          if (actualHash !== payload.sha256) {
            throw new Error('Integrity checksum mismatch');
          }

          unlockedBlob = new Blob([plainBuf], { type: payload.mimeType || 'application/octet-stream' });
          dlBtn.style.display = 'block';
          statusState = 'unlocked';
          statusEl.className = 'status ok';
          statusEl.textContent = copyMap[currentLang].unlocked;
        } catch (err) {
          unlockedBlob = null;
          dlBtn.style.display = 'none';
          statusState = 'wrongPw';
          statusEl.className = 'status err';
          statusEl.textContent = copyMap[currentLang].wrongPw;
        } finally {
          btn.disabled = false;
        }
      });
    })();
  </script>
</body>
</html>`;

  const cleanBase = (options.filename || 'secret').replace(/\.locked\.html$/i, '');
  return {
    html,
    filename: `${cleanBase}.locked.html`,
    payload,
  };
}

export function parseSelfDecryptingHtml(html: string): SelfDecryptingPayload {
  const match = html.match(
    /<script id="zk-vault-payload" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!match) {
    throw new Error('Not a valid ZK-PQC self-decrypting HTML file');
  }
  return JSON.parse(match[1]) as SelfDecryptingPayload;
}
