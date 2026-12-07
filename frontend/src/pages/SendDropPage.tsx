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

interface CreatedDropResult {
  shareUrl: string;
  dropId: string;
  expiresAt: string;
  maxDownloads: number;
  hasPin: boolean;
  tamperSealed: boolean;
}

const MAX_DROP_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_SECRET_TEXT_CHARS = 500_000; // ~500 KB plain text

const SendDropPage: React.FC = () => {
  const { t } = useLanguage();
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
  const [created, setCreated] = useState<CreatedDropResult | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackendOffline(false);

    if (inputMode === 'file' && !file) {
      toast.error(t('Choose a file to send', 'Vui lòng chọn một tệp để gửi'));
      return;
    }
    if (inputMode === 'file' && file && file.size > MAX_DROP_FILE_BYTES) {
      toast.error(
        t(
          'File exceeds the 100 MB drop limit. Use Local Encrypt (.zkenc) for files up to 500 MB.',
          'Tệp vượt quá giới hạn 100 MB của link tự hủy. Hãy dùng Mã hóa (.zkenc) cho tệp tới 500 MB.'
        )
      );
      return;
    }
    if (inputMode === 'text' && !secretText.trim()) {
      toast.error(t('Paste secret text or credentials', 'Vui lòng dán nội dung bí mật'));
      return;
    }
    if (inputMode === 'text' && secretText.length > MAX_SECRET_TEXT_CHARS) {
      toast.error(
        t(
          `Secret text exceeds ${MAX_SECRET_TEXT_CHARS.toLocaleString()} characters. Send it as a file instead.`,
          `Văn bản mật vượt quá ${MAX_SECRET_TEXT_CHARS.toLocaleString()} ký tự. Hãy gửi dưới dạng tệp tin.`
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
      toast.success(t('One-time encrypted link created!', 'Đã tạo đường link mã hóa tự hủy!'));
    } catch (err: any) {
      if (!err?.response) {
        setBackendOffline(true);
        toast.error(
          t(
            'Handoff server is offline — you can use Offline .locked.html mode instead.',
            'Server Handoff chưa bật — bạn có thể dùng chế độ Đóng gói Offline .locked.html.'
          )
        );
      } else {
        toast.error(err?.response?.data?.detail || t('Failed to create link', 'Tạo link thất bại'));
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
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">
          {t('Send a Secret File or Note That Self-Destructs', 'Gửi Tệp Hoặc Bí Mật Tự Hủy Qua 1 Đường Link')}
        </h1>
        <p className="text-sm text-secondary-600 dark:text-secondary-400">
          {t(
            'Share .env files, passwords, contracts, or ID scans safely over chat or email. The decryption key stays in the URL fragment (#) and never reaches our server.',
            'Gửi file .env, mật khẩu, hợp đồng hay ảnh CCCD qua Zalo/Slack/Email mà không để lộ lịch sử chat. Khóa giải mã nằm sau dấu # trong link — server không bao giờ nhìn thấy khóa.'
          )}
        </p>
      </div>

      {backendOffline && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-amber-900 dark:text-amber-200">
            {t(
              'No self-hosted Handoff server detected on this host. Want zero-server sharing right now?',
              'Chưa phát hiện server Handoff đang chạy. Muốn khóa tệp gửi đi không cần server ngay bây giờ?'
            )}
          </div>
          <Link
            to="/offline"
            className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap text-center"
          >
            {t('Use Offline .locked.html →', 'Dùng Két sắt .locked.html →')}
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">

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
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  setFile(e.dataTransfer.files?.[0] || null);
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
                      {t('PDF, .env, ZIP, ID scans, keys — up to 100 MB', 'PDF, .env, ZIP, ảnh CCCD, SSH key — tối đa 100 MB')}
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
                maxLength={MAX_SECRET_TEXT_CHARS}
                value={secretText}
                onChange={(e) => setSecretText(e.target.value)}
                placeholder={t(
                  'Paste API keys, passwords, .env contents, or private notes...',
                  'Dán API key, mật khẩu, nội dung .env hoặc ghi chú nhạy cảm...'
                )}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-3 text-sm font-mono"
              />
              <div className="flex items-center justify-between text-[11px] text-secondary-500">
                <span>
                  {t(
                    'Displayed as escaped plain text (<pre>) — HTML/scripts can never execute (XSS-safe).',
                    'Hiển thị dạng văn bản thuần đã thoát mã (<pre>) — chặn tuyệt đối thực thi script/XSS.'
                  )}
                </span>
                <span className="font-mono shrink-0">
                  {secretText.length.toLocaleString()} / {MAX_SECRET_TEXT_CHARS.toLocaleString()}
                </span>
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
                <option value={1}>{t('1 download (Burn immediately)', '1 lượt mở (Hủy ngay lập tức)')}</option>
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
                {t('Optional PIN (extra layer)', 'Mã PIN tùy chọn (bảo vệ kép)')}
              </label>
              <input
                type="text"
                data-testid="drop-pin-input"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={t('e.g. 482910 (optional)', 'vd: 482910 (để trống nếu không cần)')}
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
              {t(
                'Add Post-Quantum tamper-proof seal (proves content was not altered in transit)',
                'Đóng dấu chống giả mạo kháng lượng tử (chứng minh nội dung nguyên vẹn 100%)'
              )}
            </span>
          </label>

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

        {/* Right: Security Guarantees & Limits */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-secondary-500">
              {t('How Zero-Knowledge Link Works', 'Cơ chế bảo mật Link tự hủy')}
            </h2>
            <ul className="space-y-2.5 text-xs text-secondary-600 dark:text-secondary-400">
              <li className="flex gap-2">
                <LockClosedIcon className="h-4 w-4 text-primary-600 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Encrypted with AES-256-GCM inside your browser. The key lives only after "#" — browsers never send "#" fragments to any server.',
                    'Mã hóa AES-256-GCM ngay tại trình duyệt. Khóa chỉ nằm sau dấu "#" — trình duyệt không bao giờ gửi phần "#" lên server.'
                  )}
                </span>
              </li>
              <li className="flex gap-2">
                <FireIcon className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Once downloads reach 0, the encrypted blob is permanently deleted from disk (410 Gone).',
                    'Khi hết số lượt mở, bản mã bị xóa vĩnh viễn khỏi server (trả lỗi 410 Gone).'
                  )}
                </span>
              </li>
              <li className="flex gap-2">
                <ShieldCheckIcon className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Optional ML-DSA-65 (FIPS 204) seal proves the payload was not altered in transit; text drops render XSS-safely.',
                    'Dấu chống giả mạo ML-DSA-65 chứng minh dữ liệu nguyên vẹn; văn bản hiển thị an toàn chống XSS.'
                  )}
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50/80 dark:bg-secondary-900/60 p-4 space-y-2 text-xs">
            <div className="font-semibold text-secondary-800 dark:text-secondary-200">
              {t('Limits for this tool', 'Giới hạn của chức năng này')}
            </div>
            <div className="flex justify-between text-secondary-600 dark:text-secondary-400">
              <span>{t('Max file size', 'Dung lượng tệp tối đa')}</span>
              <span className="font-mono font-semibold">100 MB</span>
            </div>
            <div className="flex justify-between text-secondary-600 dark:text-secondary-400">
              <span>{t('Max secret text', 'Độ dài văn bản mật')}</span>
              <span className="font-mono font-semibold">500,000 {t('chars', 'ký tự')}</span>
            </div>
            <div className="flex justify-between text-secondary-600 dark:text-secondary-400">
              <span>{t('Max retention', 'Lưu tối đa')}</span>
              <span className="font-mono font-semibold">7 {t('days', 'ngày')}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default SendDropPage;
