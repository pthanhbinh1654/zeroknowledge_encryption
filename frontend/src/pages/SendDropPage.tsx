import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  ClipboardDocumentIcon,
  DocumentIcon,
  FireIcon,
  LockClosedIcon,
  PaperAirplaneIcon,
  ShieldCheckIcon,
  TrashIcon,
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
  filename: string;
  originalSize: number;
  isText: boolean;
  expiresAt: string;
  maxDownloads: number;
  hasPin: boolean;
  tamperSealed: boolean;
  createdAt: string;
}

interface DropLiveStatus {
  state: 'checking' | 'active' | 'burned' | 'offline';
  downloadsRemaining?: number;
}

const SENT_DROPS_KEY = 'zk_handoff_sent_drops_v1';
const MAX_HISTORY_ITEMS = 20;

function loadSentDrops(): CreatedDropResult[] {
  try {
    const raw = sessionStorage.getItem(SENT_DROPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ITEMS) : [];
  } catch {
    return [];
  }
}

function saveSentDrops(items: CreatedDropResult[]): void {
  try {
    sessionStorage.setItem(SENT_DROPS_KEY, JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // Ignore storage quota errors
  }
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
  const [sentHistory, setSentHistory] = useState<CreatedDropResult[]>(() => loadSentDrops());
  const [dropStatuses, setDropStatuses] = useState<Record<string, DropLiveStatus>>({});
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);

  const limitLabel = formatLimitLabel(limits.serverUploadMb);

  const refreshDropStatuses = useCallback(async (items: CreatedDropResult[]) => {
    if (items.length === 0) return;
    setIsRefreshingStatus(true);
    setDropStatuses((prev) => {
      const next = { ...prev };
      for (const item of items) {
        if (!next[item.dropId]) next[item.dropId] = { state: 'checking' };
      }
      return next;
    });

    const updates: Record<string, DropLiveStatus> = {};
    await Promise.all(
      items.map(async (item) => {
        try {
          const res = await apiClient.get<{ downloads_remaining: number }>(
            `/handoff/drops/${item.dropId}/meta`,
            { timeout: 6000 }
          );
          updates[item.dropId] = {
            state: 'active',
            downloadsRemaining: res.data.downloads_remaining,
          };
        } catch (err: any) {
          const code = err?.response?.status;
          if (code === 404 || code === 410) {
            updates[item.dropId] = { state: 'burned', downloadsRemaining: 0 };
          } else {
            updates[item.dropId] = { state: 'offline' };
          }
        }
      })
    );
    setDropStatuses((prev) => ({ ...prev, ...updates }));
    setIsRefreshingStatus(false);
  }, []);

  useEffect(() => {
    const initial = loadSentDrops();
    if (initial.length > 0) {
      refreshDropStatuses(initial);
    }
  }, [refreshDropStatuses]);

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

      const createdItem: CreatedDropResult = {
        shareUrl,
        dropId: res.data.drop_id,
        filename,
        originalSize: dataBytes.byteLength,
        isText: inputMode === 'text',
        expiresAt: res.data.expires_at,
        maxDownloads: res.data.max_downloads,
        hasPin: enc.hasPin,
        tamperSealed: tamperSeal,
        createdAt: new Date().toISOString(),
      };

      setCreated(createdItem);
      const nextHistory = [
        createdItem,
        ...sentHistory.filter((item) => item.dropId !== createdItem.dropId),
      ].slice(0, MAX_HISTORY_ITEMS);
      setSentHistory(nextHistory);
      saveSentDrops(nextHistory);
      setDropStatuses((prev) => ({
        ...prev,
        [createdItem.dropId]: {
          state: 'active',
          downloadsRemaining: createdItem.maxDownloads,
        },
      }));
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

  const copyShareUrl = async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast.success(t('Secret link copied!', 'Đã sao chép đường link mật!'));
  };

  const copyLink = async () => {
    if (!created) return;
    await copyShareUrl(created.shareUrl);
  };

  const removeHistoryItem = (dropId: string) => {
    const next = sentHistory.filter((item) => item.dropId !== dropId);
    setSentHistory(next);
    saveSentDrops(next);
  };

  const clearHistory = () => {
    setSentHistory([]);
    saveSentDrops([]);
    setDropStatuses({});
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

      {/* Session History of Created Links */}
      {sentHistory.length > 0 && (
        <div
          data-testid="sent-drops-history"
          className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-secondary-900 dark:text-white">
                {t('Recent Secret Links (This Session)', 'Link bí mật đã tạo trong phiên này')} ({sentHistory.length})
              </h2>
              <p className="text-[11px] text-secondary-500 dark:text-secondary-400">
                {t(
                  'Stored only in this browser tab session — check status or copy again anytime.',
                  'Chỉ lưu tạm trong phiên trình duyệt này — xem tình trạng mở hoặc sao chép gửi lại bất cứ lúc nào.'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="refresh-drop-history-btn"
                disabled={isRefreshingStatus}
                onClick={() => refreshDropStatuses(sentHistory)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-xs font-medium disabled:opacity-50"
              >
                <ArrowPathIcon className={clsx('h-3.5 w-3.5', isRefreshingStatus && 'animate-spin')} />
                {t('Refresh', 'Làm mới')}
              </button>
              <button
                type="button"
                onClick={clearHistory}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-secondary-500 hover:text-red-600 dark:hover:text-red-400"
              >
                {t('Clear', 'Xóa hết')}
              </button>
            </div>
          </div>

          <div className="divide-y divide-secondary-100 dark:divide-secondary-800">
            {sentHistory.map((item) => {
              const st = dropStatuses[item.dropId];
              const isBurned = st?.state === 'burned';
              return (
                <div
                  key={item.dropId}
                  data-testid={`sent-drop-row-${item.dropId}`}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-sm font-semibold text-secondary-900 dark:text-white truncate max-w-[240px]">
                        {item.filename}
                      </span>
                      <span
                        data-testid={`sent-drop-status-${item.dropId}`}
                        className={clsx(
                          'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap',
                          isBurned
                            ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300'
                            : st?.state === 'active'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-400'
                        )}
                      >
                        {isBurned
                          ? t('Opened / Burned', 'Đã mở hết / Tự hủy')
                          : st?.state === 'active'
                            ? t(
                                `${st.downloadsRemaining ?? item.maxDownloads}/${item.maxDownloads} left`,
                                `Còn ${st.downloadsRemaining ?? item.maxDownloads}/${item.maxDownloads} lượt`
                              )
                            : st?.state === 'offline'
                              ? t('Offline', 'Chưa kiểm tra được')
                              : t('Checking...', 'Đang kiểm tra...')}
                      </span>
                      {item.hasPin && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-primary-600 dark:text-primary-400 whitespace-nowrap">
                          <LockClosedIcon className="h-3 w-3" />
                          PIN
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-secondary-500 dark:text-secondary-400 mt-0.5">
                      {ZeroKnowledgeEncryption.formatFileSize(item.originalSize)} ·{' '}
                      {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`history-copy-${item.dropId}`}
                      disabled={isBurned}
                      onClick={() => copyShareUrl(item.shareUrl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-50 dark:bg-primary-950/50 border border-primary-200 dark:border-primary-800 text-primary-700 dark:text-primary-300 hover:bg-primary-100 dark:hover:bg-primary-900/60 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold whitespace-nowrap"
                    >
                      <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                      {t('Copy Link', 'Sao chép')}
                    </button>
                    <a
                      href={item.shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={t('Open link', 'Mở liên kết')}
                      className="p-1.5 rounded-lg border border-secondary-200 dark:border-secondary-700 text-secondary-600 dark:text-secondary-300 hover:bg-secondary-100 dark:hover:bg-secondary-800"
                    >
                      <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => removeHistoryItem(item.dropId)}
                      title={t('Remove from list', 'Xóa khỏi danh sách')}
                      className="p-1.5 rounded-lg text-secondary-400 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default SendDropPage;
