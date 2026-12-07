import React, { useRef, useState } from 'react';
import JSZip from 'jszip';
import { toast } from 'react-hot-toast';
import {
  ArrowDownTrayIcon,
  ClipboardDocumentIcon,
  DocumentIcon,
  EyeIcon,
  EyeSlashIcon,
  FolderIcon,
  LockClosedIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import {
  ZeroKnowledgeEncryption,
  ZeroKnowledgeUtils,
  createSelfDecryptingHtml,
} from '../crypto';
import { useLanguage } from '../contexts/LanguageContext';

const MAX_OFFLINE_HTML_BYTES = 50 * 1024 * 1024; // 50 MB hard cap (Base64 HTML ~67 MB)
const RECOMMENDED_OFFLINE_BYTES = 25 * 1024 * 1024; // 25 MB recommended

const OfflineVaultPage: React.FC = () => {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [senderNote, setSenderNote] = useState('');
  const [passwordHint, setPasswordHint] = useState('');
  const [isBuilding, setIsBuilding] = useState(false);

  const [generated, setGenerated] = useState<{
    html: string;
    filename: string;
    sizeBytes: number;
    elapsedMs: number;
  } | null>(null);

  const triggerDownload = (html: string, filename: string) => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error(t('Select a file or folder first', 'Vui lòng chọn tệp hoặc thư mục'));
      return;
    }
    const totalInputBytes = files.reduce((s, f) => s + f.size, 0);
    if (totalInputBytes > MAX_OFFLINE_HTML_BYTES) {
      toast.error(
        t(
          'Total size exceeds the 50 MB limit for standalone .locked.html files. Use Encrypt (.zkenc) for larger files up to 500 MB.',
          'Tổng dung lượng vượt giới hạn 50 MB của tệp .locked.html tự mở. Với tệp lớn hơn (tới 500 MB), hãy dùng mục Mã hóa (.zkenc).'
        )
      );
      return;
    }
    if (password.length < 4) {
      toast.error(t('Enter a password (at least 4 characters)', 'Nhập mật khẩu (tối thiểu 4 ký tự)'));
      return;
    }

    setIsBuilding(true);
    setGenerated(null);
    try {
      const t0 = performance.now();
      let payloadBytes: Uint8Array;
      let targetFilename: string;
      let mimeType: string;

      if (files.length === 1 && !files[0].webkitRelativePath?.includes('/')) {
        payloadBytes = new Uint8Array(await files[0].arrayBuffer());
        targetFilename = files[0].name;
        mimeType = files[0].type || 'application/octet-stream';
      } else {
        const zip = new JSZip();
        for (const f of files) {
          const relPath = f.webkitRelativePath || f.name;
          zip.file(relPath, new Uint8Array(await f.arrayBuffer()));
        }
        payloadBytes = await zip.generateAsync({ type: 'uint8array' });
        const rootName = files[0].webkitRelativePath?.split('/')[0] || 'secure-bundle';
        targetFilename = `${rootName}.zip`;
        mimeType = 'application/zip';
      }

      const result = await createSelfDecryptingHtml(payloadBytes, {
        filename: targetFilename,
        password,
        mimeType,
        senderNote,
        passwordHint,
      });

      const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
      const htmlBytes = new TextEncoder().encode(result.html).byteLength;

      setGenerated({
        html: result.html,
        filename: result.filename,
        sizeBytes: htmlBytes,
        elapsedMs,
      });

      toast.success(
        t(`Created portable ${result.filename}!`, `Đã tạo tệp két sắt ${result.filename}!`)
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Packaging failed', 'Đóng gói thất bại'));
    } finally {
      setIsBuilding(false);
    }
  };

  const totalSelectedBytes = files.reduce((s, f) => s + f.size, 0);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">
          {t('Portable Self-Decrypting Vault (.locked.html)', 'Đóng Gói Két Sắt 1 Tệp Tự Mở (.locked.html)')}
        </h1>
        <p className="text-sm text-secondary-600 dark:text-secondary-400">
          {t(
            'Lock any file or folder into a single standalone .html file. Double-click it in any browser — even offline 10 years from now with zero servers or apps.',
            'Khóa tệp hoặc cả thư mục thành 1 file .html duy nhất. Người nhận chỉ cần nhấp đúp mở bằng trình duyệt (kể cả tắt mạng, 10 năm sau không còn server) rồi nhập mật khẩu để lấy lại tệp gốc.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-8 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-6 shadow-sm space-y-5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-secondary-500">
            1. {t('Choose File or Folder', 'Chọn tệp hoặc thư mục')}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-secondary-300 dark:border-secondary-700 text-xs font-semibold hover:bg-secondary-100 dark:hover:bg-secondary-800"
            >
              <DocumentIcon className="h-4 w-4" />
              {t('File', 'Tệp')}
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-secondary-300 dark:border-secondary-700 text-xs font-semibold hover:bg-secondary-100 dark:hover:bg-secondary-800"
            >
              <FolderIcon className="h-4 w-4" />
              {t('Folder', 'Thư mục')}
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          data-testid="offline-file-input"
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            setFiles(Array.from(e.target.files || []));
            setGenerated(null);
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
          className="hidden"
          onChange={(e) => {
            setFiles(Array.from(e.target.files || []));
            setGenerated(null);
          }}
        />

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            setFiles(Array.from(e.dataTransfer.files || []));
            setGenerated(null);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-xl border-2 border-dashed border-secondary-300 dark:border-secondary-700 hover:border-primary-500 p-7 text-center transition-colors"
        >
          {files.length === 0 ? (
            <div>
              <p className="text-sm font-medium text-secondary-600 dark:text-secondary-400">
                {t('Drop files here to lock into a self-decrypting .html vault', 'Kéo thả tệp vào đây để khóa thành file .html tự giải mã')}
              </p>
              <p className="text-xs text-secondary-500 mt-1">
                {t('Recommended ≤ 25 MB · Maximum 50 MB (Base64 embedded HTML)', 'Khuyến nghị ≤ 25 MB · Tối đa 50 MB (nhúng Base64 vào HTML)')}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="text-sm font-semibold text-primary-600 dark:text-primary-400">
                {files.length === 1 ? files[0].name : `${files.length} files (auto-zipped)`} ·{' '}
                {ZeroKnowledgeEncryption.formatFileSize(totalSelectedBytes)}
              </div>
              {totalSelectedBytes > RECOMMENDED_OFFLINE_BYTES && (
                <div className="text-xs text-amber-600 dark:text-amber-400">
                  {totalSelectedBytes > MAX_OFFLINE_HTML_BYTES
                    ? t('Exceeds 50 MB limit — please use Encrypt (.zkenc) instead.', 'Vượt giới hạn 50 MB — hãy dùng mục Mã hóa (.zkenc).')
                    : t('Large HTML file (>25 MB) may take a few seconds to open in browser.', 'Tệp lớn (>25 MB) có thể mất vài giây khi mở trình duyệt.')}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold">{t('Unlock Password', 'Mật khẩu mở két')}</label>
              <div className="flex items-center gap-3">
                {password && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(password);
                        toast.success(t('Password copied!', 'Đã sao chép mật khẩu!'));
                      } catch {
                        // ignore
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                  >
                    <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                    {t('Copy', 'Chép')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    const pw = ZeroKnowledgeUtils.generateRandomPassword(18);
                    setPassword(pw);
                    setShowPassword(true);
                    try {
                      await navigator.clipboard.writeText(pw);
                      toast.success(t('Generated & copied strong password', 'Đã sinh & sao chép mật khẩu mạnh'));
                    } catch {
                      toast.success(t('Generated strong password', 'Đã sinh mật khẩu mạnh'));
                    }
                  }}
                  className="text-xs text-primary-600 dark:text-primary-400 hover:underline font-medium"
                >
                  {t('Generate', 'Tạo mật khẩu')}
                </button>
              </div>
            </div>
            <div className="relative">
              <input
                data-testid="offline-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('Strong password', 'Nhập mật khẩu mạnh')}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 pl-3 pr-10 py-2 text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200"
              >
                {showPassword ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">
              {t('Password Hint (optional)', 'Gợi ý mật khẩu (tùy chọn)')}
            </label>
            <input
              type="text"
              value={passwordHint}
              onChange={(e) => setPasswordHint(e.target.value)}
              placeholder={t('e.g. Sent via SMS', 'vd: Đã gửi qua tin nhắn SMS')}
              className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5">
            {t('Note shown before unlocking (optional)', 'Lời nhắn hiển thị trước khi mở (tùy chọn)')}
          </label>
          <input
            type="text"
            data-testid="offline-note-input"
            value={senderNote}
            onChange={(e) => setSenderNote(e.target.value)}
            placeholder={t('e.g. Q4 Signed Contract — open offline in Chrome/Edge', 'vd: Hợp đồng quý 4 — nhấp đúp mở bằng trình duyệt')}
            className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          data-testid="build-offline-html-btn"
          disabled={isBuilding || files.length === 0}
          className="w-full py-3 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          <LockClosedIcon className="h-4 w-4" />
          {isBuilding
            ? t('Packaging Portable HTML Vault...', 'Đang đóng gói tệp .locked.html...')
            : t('Create Portable .locked.html File', 'Tạo tệp .locked.html Tự Mở')}
        </button>

        {generated && (
          <div
            data-testid="offline-html-result"
            className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-0.5">
              <div className="font-semibold text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <ShieldCheckIcon className="h-5 w-5" />
                <span>{generated.filename}</span>
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-400">
                {ZeroKnowledgeEncryption.formatFileSize(generated.sizeBytes)} · {generated.elapsedMs} ms ·{' '}
                {t('Works 100% offline forever', 'Mở được vĩnh viễn không cần mạng')}
              </div>
            </div>
            <button
              type="button"
              data-testid="download-offline-html-btn"
              onClick={() => triggerDownload(generated.html, generated.filename)}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <ArrowDownTrayIcon className="h-4 w-4" />
              {t('Download .locked.html', 'Tải .locked.html')}
            </button>
          </div>
        )}
      </form>

      <aside className="lg:col-span-4 space-y-4">
        <div className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-3 text-xs text-secondary-600 dark:text-secondary-400">
          <h2 className="text-xs font-bold uppercase tracking-wider text-secondary-500">
            {t('When to use .locked.html', 'Khi nào nên dùng .locked.html?')}
          </h2>
          <p>
            {t(
              'Best for sending contracts, recovery codes, or personal documents via Email/USB to someone who does not have this app installed.',
              'Lý tưởng khi gửi hợp đồng, mã khôi phục, giấy tờ qua Email/USB cho người nhận không cài phần mềm nào.'
            )}
          </p>
          <div className="pt-2 border-t border-secondary-100 dark:border-secondary-800 space-y-1.5">
            <div className="flex justify-between">
              <span>{t('Recommended size', 'Khuyến nghị')}</span>
              <span className="font-mono font-semibold">≤ 25 MB</span>
            </div>
            <div className="flex justify-between">
              <span>{t('Hard limit', 'Giới hạn tối đa')}</span>
              <span className="font-mono font-semibold">50 MB</span>
            </div>
            <div className="flex justify-between">
              <span>{t('Crypto inside HTML', 'Mật mã tích hợp')}</span>
              <span className="font-mono font-semibold">PBKDF2 + AES-GCM</span>
            </div>
            <div className="flex justify-between">
              <span>{t('Network policy', 'Chính sách mạng')}</span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">CSP: 0 network</span>
            </div>
          </div>
        </div>
      </aside>
      </div>
    </div>
  );
};

export default OfflineVaultPage;
