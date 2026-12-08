import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  ClipboardDocumentIcon,
  DocumentIcon,
  FireIcon,
  LockClosedIcon,
  PaperAirplaneIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import clsx from 'clsx';
import { ZeroKnowledgeEncryption, encryptForDrop } from '../crypto';
import { apiClient } from '../lib/api';
import { useLanguage } from '../contexts/LanguageContext';
import {
  formatLimitLabel,
  useAppLimits,
  validateFilesAgainstLimit,
} from '../config/limits';
import {
  type BilingualMessage,
  msg,
  resolveMsg,
  toFriendlyError,
} from '../utils/userFeedback';

interface CreatedDropResult {
  shareUrl: string;
  dropId: string;
  expiresAt: string;
  maxDownloads: number;
  hasPin: boolean;
  tamperSealed: boolean;
}

const SendDropPage: React.FC = () => {
  const { lang, t } = useLanguage();
  const limits = useAppLimits();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [secretText, setSecretText] = useState('');
  const [secretTitle, setSecretTitle] = useState('.env.secret');

  const [maxDownloads, setMaxDownloads] = useState(1);
  const [ttlHours, setTtlHours] = useState(24);
  const [pin, setPin] = useState('');
  const [tamperSeal, setTamperSeal] = useState(true);

  const [isSending, setIsSending] = useState(false);
  const [backendOffline, setBackendOffline] = useState(false);
  const [formError, setFormError] = useState<BilingualMessage | null>(null);
  const [created, setCreated] = useState<CreatedDropResult | null>(null);

  const limitLabel = formatLimitLabel(limits.serverUploadMb);

  const handleSelectFile = (picked: File | null) => {
    setFormError(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const sizeErr = validateFilesAgainstLimit(
      [picked],
      limits.serverUploadBytes,
      limits.serverUploadMb
    );
    if (sizeErr) {
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setFormError(sizeErr);
      return;
    }
    setFile(picked);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackendOffline(false);
    setFormError(null);

    if (inputMode === 'file' && !file) {
      setFormError(msg('Please select a file to send.', 'Vui lòng chọn tệp cần gửi.'));
      return;
    }
    if (inputMode === 'file' && file) {
      const sizeErr = validateFilesAgainstLimit(
        [file],
        limits.serverUploadBytes,
        limits.serverUploadMb
      );
      if (sizeErr) {
        setFormError(sizeErr);
        return;
      }
    }
    if (inputMode === 'text' && !secretText.trim()) {
      setFormError(msg('Please enter your secret text.', 'Vui lòng nhập nội dung bí mật.'));
      return;
    }
    if (inputMode === 'text' && secretText.length > limits.secretTextMaxChars) {
      setFormError(
        msg(
          `Text exceeds ${limits.secretTextMaxChars.toLocaleString()} characters. Send it as a file instead.`,
          `Văn bản vượt quá ${limits.secretTextMaxChars.toLocaleString()} ký tự. Hãy gửi dưới dạng tệp tin.`
        )
      );
      return;
    }

    setIsSending(true);
    try {
      const dataBytes =
        inputMode === 'file'
          ? new Uint8Array(await file!.arrayBuffer())
          : new TextEncoder().encode(secretText);
      const filename =
        inputMode === 'file'
          ? file!.name
          : (secretTitle.trim() || 'secret.txt');
      const contentType =
        inputMode === 'file'
          ? file!.type || 'application/octet-stream'
          : 'text/plain;charset=utf-8';

      const enc = await encryptForDrop(dataBytes, {
        pin: pin.trim() || undefined,
        tamperSeal,
      });

      const formData = new FormData();
      formData.append(
        'file',
        new Blob([enc.ciphertext.buffer as ArrayBuffer], { type: 'application/octet-stream' }),
        'drop.bin'
      );
      formData.append(
        'metadata_json',
        JSON.stringify({
          filename,
          content_type: contentType,
          is_text: inputMode === 'text',
          original_size: dataBytes.byteLength,
          iv: enc.iv,
          auth_tag: enc.authTag,
          has_pin: enc.hasPin,
          pin_salt: enc.pinSalt,
          max_downloads: maxDownloads,
          ttl_hours: ttlHours,
          signature: enc.signature,
          signature_algorithm: enc.signatureAlgorithm,
          signer_public_key: enc.signerPublicKey,
        })
      );

      const res = await apiClient.post<{
        drop_id: string;
        expires_at: string;
        max_downloads: number;
      }>('/handoff/drops', formData);

      const base = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, '');
      const shareUrl = `${base}/s/${res.data.drop_id}#${enc.urlKey}`;

      setCreated({
        shareUrl,
        dropId: res.data.drop_id,
        expiresAt: res.data.expires_at,
        maxDownloads: res.data.max_downloads,
        hasPin: enc.hasPin,
        tamperSealed: tamperSeal,
      });
    } catch (err: any) {
      if (!err?.response) {
        setBackendOffline(true);
      } else {
        setFormError(toFriendlyError(err, 'upload'));
      }
    } finally {
      setIsSending(false);
    }
  };

  const copyLink = async () => {
    if (!created) return;
    await navigator.clipboard.writeText(created.shareUrl);
    toast.success(t('Secret link copied!', 'Đã sao chép đường link mật!'));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          {t('Send Secret Link', 'Gửi bí mật tự hủy')}
        </h1>
        <p className="text-xs sm:text-sm text-secondary-500 dark:text-secondary-400 mt-0.5">
          {t(
            `Encrypted in browser · key stays in #link · max ${limitLabel} on this device.`,
            `Mã hóa tại máy · khóa nằm sau dấu # · tối đa ${limitLabel} trên máy này.`
          )}
        </p>
      </div>

      {backendOffline && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-amber-900 dark:text-amber-200">
            {t('Server offline — switch to Offline .locked.html.', 'Server chưa bật — dùng tệp Offline .locked.html.')}
          </div>
          <Link
            to="/offline"
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap text-center"
          >
            {t('Offline .html →', 'Tệp Offline →')}
          </Link>
        </div>
      )}

      {!created ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-6 shadow-sm space-y-5"
        >
          {/* File vs Text toggle */}
          <div className="inline-flex rounded-lg bg-secondary-100 dark:bg-secondary-800 p-1">
            <button
              type="button"
              data-testid="send-tab-file"
              onClick={() => setInputMode('file')}
              className={clsx(
                'px-4 py-1.5 rounded-md text-sm font-semibold transition-colors',
                inputMode === 'file'
                  ? 'bg-white dark:bg-secondary-900 text-primary-600 shadow-sm'
                  : 'text-secondary-600 dark:text-secondary-400'
              )}
            >
              {t('Send a File', 'Gửi Tệp tin')}
            </button>
            <button
              type="button"
              data-testid="send-tab-text"
              onClick={() => setInputMode('text')}
              className={clsx(
                'px-4 py-1.5 rounded-md text-sm font-semibold transition-colors',
                inputMode === 'text'
                  ? 'bg-white dark:bg-secondary-900 text-primary-600 shadow-sm'
                  : 'text-secondary-600 dark:text-secondary-400'
              )}
            >
              {t('Paste Secret Text (.env / Key)', 'Dán Văn bản mật (.env / Key)')}
            </button>
          </div>

          {inputMode === 'file' ? (
            <div key="send-mode-file">
              <input
                key="drop-file-input"
                ref={fileInputRef}
                data-testid="drop-file-input"
                type="file"
                className="hidden"
                onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
              />
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleSelectFile(e.dataTransfer.files?.[0] || null);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-xl border-2 border-dashed border-secondary-300 dark:border-secondary-700 hover:border-primary-500 p-8 text-center transition-colors"
              >
                <DocumentIcon className="h-9 w-9 mx-auto text-secondary-400 mb-2" />
                {file ? (
                  <div>
                    <div className="font-semibold text-primary-600 dark:text-primary-400 break-all">{file.name}</div>
                    <div className="text-xs text-secondary-500 mt-0.5">
                      {ZeroKnowledgeEncryption.formatFileSize(file.size)}
                    </div>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-medium">
                      {t('Drop any sensitive file here or click to choose', 'Kéo thả tệp nhạy cảm vào đây hoặc nhấn để chọn')}
                    </p>
                    <p className="text-xs text-secondary-500 mt-1">
                      {t(
                        `PDF, .env, ZIP, images — max ${limitLabel} (auto-measured)`,
                        `PDF, .env, ZIP, ảnh — tối đa ${limitLabel} (tự đo theo máy)`
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div key="send-mode-text" className="space-y-3">
              <input
                key="drop-text-title"
                type="text"
                data-testid="drop-text-title"
                value={secretTitle}
                onChange={(e) => setSecretTitle(e.target.value)}
                placeholder={t('Label (e.g. .env.production)', 'Tên nhãn (vd: .env.production)')}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
              />
              <textarea
                data-testid="drop-text-input"
                rows={6}
                maxLength={limits.secretTextMaxChars}
                value={secretText}
                onChange={(e) => setSecretText(e.target.value)}
                placeholder={t(
                  'Paste API keys, passwords, .env contents, or private notes...',
                  'Dán API key, mật khẩu, nội dung .env hoặc ghi chú nhạy cảm...'
                )}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-3 text-sm font-mono"
              />
              <div className="flex justify-end text-[11px] text-secondary-500 font-mono">
                {secretText.length.toLocaleString()} / {limits.secretTextMaxChars.toLocaleString()}
              </div>
            </div>
          )}

          {/* Simple Human Burn Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                {t('Self-destruct after', 'Tự hủy sau')}
              </label>
              <select
                data-testid="drop-max-downloads"
                value={maxDownloads}
                onChange={(e) => setMaxDownloads(Number(e.target.value))}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
              >
                <option value={1}>{t('1 view (auto-burn)', '1 lượt mở (tự hủy)')}</option>
                <option value={3}>{t('3 downloads', '3 lượt mở')}</option>
                <option value={5}>{t('5 downloads', '5 lượt mở')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                {t('Expires in', 'Hết hạn sau')}
              </label>
              <select
                value={ttlHours}
                onChange={(e) => setTtlHours(Number(e.target.value))}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
              >
                <option value={1}>{t('1 hour', '1 giờ')}</option>
                <option value={24}>{t('24 hours', '24 giờ')}</option>
                <option value={168}>{t('7 days', '7 ngày')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                {t('Optional PIN', 'Mã PIN (tùy chọn)')}
              </label>
              <input
                type="text"
                data-testid="drop-pin-input"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={t('e.g. 482910', 'vd: 482910')}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-secondary-600 dark:text-secondary-400 cursor-pointer">
            <input
              type="checkbox"
              checked={tamperSeal}
              onChange={(e) => setTamperSeal(e.target.checked)}
              className="rounded border-secondary-300 text-primary-600"
            />
            <span>
              {t('Tamper-proof seal', 'Đóng dấu chống chỉnh sửa')}
            </span>
          </label>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {resolveMsg(formError, lang)}
            </div>
          )}

          <button
            type="submit"
            data-testid="create-drop-btn"
            disabled={isSending}
            className="w-full py-3 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <PaperAirplaneIcon className="h-4 w-4" />
            {isSending
              ? t('Encrypting & Creating Link...', 'Đang mã hóa & tạo đường link...')
              : t('Encrypt & Create Self-Destructing Link', 'Mã hóa & Tạo Link Tự Hủy')}
          </button>
        </form>
      ) : (
        <div
          data-testid="created-drop-card"
          className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-secondary-900 p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-lg">
            <ShieldCheckIcon className="h-6 w-6" />
            <span>{t('Your Zero-Knowledge Secret Link is Ready', 'Đường link bí mật Zero-Knowledge đã sẵn sàng')}</span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              readOnly
              data-testid="created-drop-url"
              value={created.shareUrl}
              className="flex-1 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-950 px-3 py-2.5 text-xs font-mono"
            />
            <button
              type="button"
              data-testid="copy-drop-url-btn"
              onClick={copyLink}
              className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <ClipboardDocumentIcon className="h-4 w-4" />
              {t('Copy Link', 'Sao chép Link')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-secondary-600 dark:text-secondary-400 bg-secondary-50 dark:bg-secondary-950 p-3 rounded-lg">
            <div className="flex items-center gap-1.5">
              <FireIcon className="h-4 w-4 text-orange-500" />
              <span>
                {t(`Burns after ${created.maxDownloads} download(s)`, `Tự hủy sau ${created.maxDownloads} lượt mở`)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <LockClosedIcon className="h-4 w-4 text-primary-500" />
              <span>
                {created.hasPin
                  ? t('PIN protected (send PIN separately)', 'Có khóa PIN (gửi mã PIN riêng)')
                  : t('Key lives only in # fragment', 'Khóa chỉ nằm sau dấu #')}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheckIcon className="h-4 w-4 text-emerald-500" />
              <span>
                {created.tamperSealed
                  ? t('ML-DSA-65 Tamper Seal active', 'Đã đóng dấu chống giả mạo')
                  : t('AES-256-GCM authenticated', 'Xác thực AES-256-GCM')}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => {
                setCreated(null);
                setFile(null);
                setSecretText('');
                setPin('');
              }}
              className="text-sm font-semibold text-primary-600 dark:text-primary-400 hover:underline"
            >
              {t('← Send another secret', '← Gửi bí mật khác')}
            </button>
            <a
              href={created.shareUrl}
              className="text-xs font-medium text-secondary-500 hover:text-secondary-900 dark:hover:text-white underline"
            >
              {t('Test opening link →', 'Thử mở đường link →')}
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default SendDropPage;
