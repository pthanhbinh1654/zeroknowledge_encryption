import React, { useEffect, useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  ArrowDownTrayIcon,
  CheckBadgeIcon,
  ClipboardDocumentIcon,
  ExclamationTriangleIcon,
  FireIcon,
  LockOpenIcon,
} from '@heroicons/react/24/outline';
import { ZeroKnowledgeEncryption, decryptFromDrop } from '../crypto';
import { apiClient } from '../lib/api';
import { useLanguage } from '../contexts/LanguageContext';
import {
  type BilingualMessage,
  msg,
  resolveMsg,
  toFriendlyError,
} from '../utils/userFeedback';

interface DropMeta {
  drop_id: string;
  filename: string;
  content_type: string;
  is_text: boolean;
  original_size: number;
  iv: string;
  auth_tag: string;
  has_pin: boolean;
  pin_salt: string;
  signature?: string;
  signature_algorithm?: string;
  signer_public_key?: string;
  downloads_remaining: number;
  max_downloads: number;
  expires_at?: string;
}

const OpenDropPage: React.FC = () => {
  const { dropId } = useParams<{ dropId: string }>();
  const location = useLocation();
  const { lang, t } = useLanguage();

  const urlKey = location.hash.replace(/^#/, '').trim();
  const [meta, setMeta] = useState<DropMeta | null>(null);
  const [loadError, setLoadError] = useState<BilingualMessage | null>(null);
  const [unlockError, setUnlockError] = useState<BilingualMessage | null>(null);
  const [pin, setPin] = useState('');
  const [isUnlocking, setIsUnlocking] = useState(false);

  const [claimedDrop, setClaimedDrop] = useState<{
    ciphertext: Uint8Array;
    isBurned: boolean;
  } | null>(null);
  const [revealedText, setRevealedText] = useState<string | null>(null);
  const [downloadedBytes, setDownloadedBytes] = useState<Uint8Array | null>(null);
  const [burnedNow, setBurnedNow] = useState(false);
  const [sealVerified, setSealVerified] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const fetchMeta = async () => {
      if (!dropId) return;
      try {
        const res = await apiClient.get<DropMeta>(`/handoff/drops/${dropId}/meta`);
        if (active) setMeta(res.data);
      } catch (err: any) {
        if (active) {
          setLoadError(toFriendlyError(err, 'drop'));
        }
      }
    };
    fetchMeta();
    return () => {
      active = false;
    };
  }, [dropId]);

  const triggerDownload = (bytes: Uint8Array, filename: string, mime: string) => {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meta || !dropId) return;
    if (!urlKey) {
      setUnlockError(
        msg(
          'Missing decryption key after "#". Ask the sender for the complete link.',
          'Thiếu khóa giải mã sau dấu "#". Hãy xin người gửi lại đủ đường link.'
        )
      );
      return;
    }
    if (meta.has_pin && !pin.trim()) {
      setUnlockError(msg('Please enter the PIN from the sender.', 'Vui lòng nhập mã PIN từ người gửi.'));
      return;
    }

    setUnlockError(null);
    setIsUnlocking(true);
    try {
      let ciphertext: Uint8Array;
      let isBurned: boolean;

      if (claimedDrop) {
        ciphertext = claimedDrop.ciphertext;
        isBurned = claimedDrop.isBurned;
      } else {
        const res = await apiClient.post<ArrayBuffer>(
          `/handoff/drops/${dropId}/claim`,
          undefined,
          { responseType: 'arraybuffer' }
        );
        ciphertext = new Uint8Array(res.data);
        isBurned = String(res.headers?.['x-drop-burned']).toLowerCase() === 'true';
        // Cache claimed ciphertext in memory so retrying a mistyped PIN still succeeds
        setClaimedDrop({ ciphertext, isBurned });
      }

      const decrypted = await decryptFromDrop(
        ciphertext,
        meta.iv,
        meta.auth_tag,
        urlKey,
        {
          pin: meta.has_pin ? pin.trim() : undefined,
          pinSalt: meta.pin_salt || undefined,
          signature: meta.signature,
          signatureAlgorithm: meta.signature_algorithm,
          signerPublicKey: meta.signer_public_key,
        }
      );

      setBurnedNow(isBurned);
      setMeta((prev) =>
        prev
          ? { ...prev, downloads_remaining: isBurned ? 0 : Math.max(0, prev.downloads_remaining - 1) }
          : prev
      );
      setSealVerified(decrypted.signatureVerified);
      setDownloadedBytes(decrypted.plaintext);

      if (meta.is_text) {
        setRevealedText(new TextDecoder().decode(decrypted.plaintext));
      }
      // Do NOT auto-download: let user inspect verified status and click Download explicitly
    } catch (err: any) {
      setUnlockError(
        meta.has_pin
          ? msg('Wrong PIN or damaged link. Please check and try again.', 'Sai mã PIN hoặc link bị hỏng. Vui lòng thử lại.')
          : toFriendlyError(err, 'decrypt')
      );
    } finally {
      setIsUnlocking(false);
    }
  };

  if (loadError) {
    return (
      <div
        data-testid="drop-burned-card"
        className="max-w-lg mx-auto rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-8 text-center space-y-4 shadow-sm"
      >
        <FireIcon className="h-12 w-12 mx-auto text-orange-500" />
        <h1 className="text-xl font-bold">{t('Secret No Longer Available', 'Bí mật không còn tồn tại')}</h1>
        <p className="text-sm text-secondary-600 dark:text-secondary-400">{resolveMsg(loadError, lang)}</p>
        <Link
          to="/"
          className="inline-block px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold"
        >
          {t('Send a New Secret', 'Tạo Link Bí Mật Mới')}
        </Link>
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="max-w-lg mx-auto text-center py-12 text-sm text-secondary-500">
        {t('Loading encrypted drop metadata...', 'Đang tải thông tin tệp bí mật...')}
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-6 shadow-sm space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-100 text-primary-700 dark:bg-primary-950 dark:text-primary-300 mb-2">
            {t('Zero-Knowledge Secret Delivery', 'Tài liệu mã hóa đầu cuối')}
          </span>
          <h1 className="text-xl font-bold break-all">{meta.filename}</h1>
          <p className="text-xs text-secondary-500 mt-1">
            {ZeroKnowledgeEncryption.formatFileSize(meta.original_size)} ·{' '}
            {t(`${meta.downloads_remaining} download(s) remaining`, `Còn ${meta.downloads_remaining} lượt mở`)}
          </p>
        </div>
      </div>

      {!urlKey && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
          <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
          <span>
            {t(
              'Missing decryption key after "#" in this URL. Ask the sender for the complete link.',
              'Đường link bị thiếu phần khóa giải mã sau dấu "#". Hãy xin lại link đầy đủ từ người gửi.'
            )}
          </span>
        </div>
      )}

      {!downloadedBytes ? (
        <form onSubmit={handleUnlock} className="space-y-4">
          {meta.has_pin && (
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                {t('Enter Sender PIN', 'Nhập mã PIN từ người gửi')}
              </label>
              <input
                type="password"
                data-testid="open-drop-pin-input"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={t('PIN required to unlock', 'Nhập mã PIN để mở khóa')}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
              />
            </div>
          )}

          {unlockError && (
            <div
              data-testid="open-drop-error"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
            >
              <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{resolveMsg(unlockError, lang)}</span>
            </div>
          )}

          <button
            type="submit"
            data-testid="claim-drop-btn"
            disabled={isUnlocking || !urlKey}
            className="w-full py-3 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <LockOpenIcon className="h-4 w-4" />
            {isUnlocking
              ? t('Decrypting locally...', 'Đang giải mã trên trình duyệt...')
              : meta.is_text
                ? t('Unlock & Reveal Secret', 'Mở khóa & Xem nội dung mật')
                : t('Unlock File', 'Mở khóa tệp')}
          </button>
        </form>
      ) : (
        <div data-testid="drop-unlocked-card" className="space-y-4">
          <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-sm">
              <CheckBadgeIcon className="h-5 w-5 shrink-0" />
              <span>
                {sealVerified
                  ? t('Verified & Tamper-Seal Authentic', 'Nguyên vẹn 100% · Chữ ký chống giả mạo hợp lệ')
                  : t('Decrypted & Integrity Verified', 'Đã giải mã & Xác minh toàn vẹn')}
              </span>
            </div>
            {burnedNow && (
              <div>
                {t(
                  'This secret has now self-destructed and been permanently deleted from the server.',
                  'Bản mã trên server đã tự hủy vĩnh viễn sau lượt mở này.'
                )}
              </div>
            )}
          </div>

          {/* Primary actions pinned ABOVE content so long secrets/files never require scrolling */}
          <div className="flex flex-wrap items-center gap-2">
            {revealedText !== null && (
              <button
                type="button"
                data-testid="copy-drop-text-btn"
                onClick={async () => {
                  await navigator.clipboard.writeText(revealedText);
                  toast.success(t('Copied secret text', 'Đã sao chép nội dung'));
                }}
                className="flex-1 min-w-[140px] py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <ClipboardDocumentIcon className="h-4 w-4" />
                {t('Copy Secret', 'Sao chép nội dung')}
              </button>
            )}
            <button
              type="button"
              data-testid="download-drop-file-btn"
              onClick={() => triggerDownload(downloadedBytes, meta.filename, meta.content_type)}
              className={
                revealedText !== null
                  ? 'py-2.5 px-4 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-100 text-sm font-semibold inline-flex items-center justify-center gap-1.5'
                  : 'w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2'
              }
            >
              <ArrowDownTrayIcon className="h-4 w-4" />
              {t('Download File', 'Tải tệp gốc')}
            </button>
          </div>

          {revealedText !== null && (
            <pre
              data-testid="revealed-secret-text"
              className="p-3.5 rounded-lg bg-secondary-950 text-emerald-300 text-xs font-mono overflow-x-auto max-h-[60vh] overflow-y-auto whitespace-pre-wrap break-all"
            >
              {revealedText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

export default OpenDropPage;
