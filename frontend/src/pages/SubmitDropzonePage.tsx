import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckBadgeIcon,
  CloudArrowUpIcon,
  DocumentIcon,
  ShieldCheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { ZeroKnowledgeEncryption } from '../crypto';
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

interface PublicRequestMeta {
  request_id: string;
  title: string;
  description: string;
  kem_algorithm: 'Kyber1024' | 'X25519';
  public_key_b64: string;
  remaining_slots: number;
  max_files: number;
  expires_at?: string;
}

const SubmitDropzonePage: React.FC = () => {
  const { requestId } = useParams<{ requestId: string }>();
  const { lang, t } = useLanguage();
  const limits = useAppLimits();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [meta, setMeta] = useState<PublicRequestMeta | null>(null);
  const [loadError, setLoadError] = useState<BilingualMessage | null>(null);
  const [submitError, setSubmitError] = useState<BilingualMessage | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [senderNote, setSenderNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number; filename: string } | null>(null);
  const [submittedCount, setSubmittedCount] = useState<number>(0);

  const limitLabel = formatLimitLabel(limits.serverUploadMb);

  const handleSelectFiles = (pickedList: FileList | File[] | null, append = false) => {
    setSubmitError(null);
    const incoming = pickedList ? Array.from(pickedList) : [];
    if (incoming.length === 0) return;

    // Validate every picked file immediately against per-file upload ceiling
    for (const f of incoming) {
      const sizeErr = validateFilesAgainstLimit(
        [f],
        limits.serverUploadBytes,
        limits.serverUploadMb
      );
      if (sizeErr) {
        if (fileInputRef.current) fileInputRef.current.value = '';
        setSubmitError(sizeErr);
        return;
      }
    }

    const merged = append
      ? [
          ...files,
          ...incoming.filter(
            (n) => !files.some((e) => e.name === n.name && e.size === n.size && e.lastModified === n.lastModified)
          ),
        ]
      : incoming;

    if (meta && merged.length > meta.remaining_slots) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSubmitError(
        msg(
          `This dropzone has only ${meta.remaining_slots} slot(s) remaining (you selected ${merged.length} files).`,
          `Hộp thư này chỉ còn ${meta.remaining_slots} lượt nhận tệp (bạn đang chọn ${merged.length} tệp).`
        )
      );
      return;
    }

    setFiles(merged);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeFileAt = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setSubmitError(null);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!requestId) return;
      try {
        const res = await apiClient.get<PublicRequestMeta>(`/handoff/requests/${requestId}`);
        if (active) setMeta(res.data);
      } catch (err) {
        if (active) {
          setLoadError(toFriendlyError(err, 'drop'));
        }
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [requestId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meta || files.length === 0 || !requestId) return;
    setSubmitError(null);

    if (files.length > meta.remaining_slots) {
      setSubmitError(
        msg(
          `This dropzone has only ${meta.remaining_slots} slot(s) remaining.`,
          `Hộp thư này chỉ còn ${meta.remaining_slots} lượt nhận tệp.`
        )
      );
      return;
    }

    for (const f of files) {
      const sizeErr = validateFilesAgainstLimit(
        [f],
        limits.serverUploadBytes,
        limits.serverUploadMb
      );
      if (sizeErr) {
        setSubmitError(sizeErr);
        return;
      }
    }

    setIsSubmitting(true);
    let sentNow = 0;
    try {
      const recipientPub = ZeroKnowledgeEncryption.base64ToArrayBuffer(meta.public_key_b64);

      for (let i = 0; i < files.length; i++) {
        const currentFile = files[i];
        setUploadProgress({ current: i + 1, total: files.length, filename: currentFile.name });

        const rawBytes = new Uint8Array(await currentFile.arrayBuffer());
        // Encrypt invisibly with recipient's Post-Quantum ML-KEM-1024 public key
        const encrypted = await ZeroKnowledgeEncryption.encrypt(rawBytes, {
          algorithm: 'AES-256-GCM',
          keyDerivation: 'Argon2id',
          useKeyWrap: true,
          keyWrapAlgorithm: meta.kem_algorithm,
          publicKey: recipientPub,
        });
        encrypted.metadata.filename = currentFile.name;

        const formData = new FormData();
        formData.append(
          'file',
          new Blob([encrypted.encryptedData.buffer as ArrayBuffer], {
            type: 'application/octet-stream',
          }),
          `${currentFile.name}.enc`
        );
        formData.append('metadata_json', JSON.stringify(encrypted.metadata));
        formData.append('sender_note', senderNote.trim());

        await apiClient.post(`/handoff/requests/${requestId}/submit`, formData);
        sentNow += 1;
        setMeta((prev) =>
          prev ? { ...prev, remaining_slots: Math.max(0, prev.remaining_slots - 1) } : prev
        );
      }

      setSubmittedCount(sentNow);
      setFiles([]);
      setSenderNote('');
    } catch (err: any) {
      // Remove already-uploaded files so retry only re-sends remaining ones
      if (sentNow > 0) {
        setFiles((prev) => prev.slice(sentNow));
      }
      setSubmitError(toFriendlyError(err, 'upload'));
    } finally {
      setUploadProgress(null);
      setIsSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-8 text-center space-y-2 shadow-sm">
        <h1 className="text-lg font-bold">{t('Receive Link Unavailable', 'Link không khả dụng')}</h1>
        <p className="text-sm text-secondary-500">{resolveMsg(loadError, lang)}</p>
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="max-w-lg mx-auto text-center py-12 text-sm text-secondary-500">
        {t('Loading secure dropzone...', 'Đang tải hộp thư bảo mật...')}
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-6 shadow-sm space-y-5">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          <ShieldCheckIcon className="h-4 w-4" />
          {t('End-to-End Post-Quantum Encrypted Dropzone', 'Hộp thư Mã hóa Kháng lượng tử Đầu cuối')}
        </span>
        <h1 className="text-2xl font-bold">{meta.title}</h1>
        {meta.description && (
          <p className="text-sm text-secondary-600 dark:text-secondary-400">{meta.description}</p>
        )}
      </div>

      {submittedCount > 0 ? (
        <div
          data-testid="submit-success-card"
          className="p-6 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2"
        >
          <CheckBadgeIcon className="h-10 w-10 mx-auto text-emerald-600" />
          <div className="font-bold text-emerald-800 dark:text-emerald-300">
            {submittedCount === 1
              ? t('File Encrypted & Delivered Safely', 'Tệp đã được mã hóa & gửi an toàn')
              : t(
                  `${submittedCount} Files Encrypted & Delivered Safely`,
                  `Đã mã hóa & gửi an toàn ${submittedCount} tệp`
                )}
          </div>
          <p className="text-xs text-emerald-700 dark:text-emerald-400">
            {t(
              'Your files were encrypted inside your browser before uploading. Only the requester can unlock them.',
              'Các tệp đã được mã hóa ngay trên trình duyệt trước khi gửi. Chỉ người tạo link mới mở được.'
            )}
          </p>
          {meta.remaining_slots > 0 && (
            <button
              type="button"
              onClick={() => setSubmittedCount(0)}
              className="mt-2 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline"
            >
              {t('Send more files', 'Gửi thêm tệp khác')}
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            ref={fileInputRef}
            data-testid="dropzone-file-input"
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleSelectFiles(e.target.files, files.length > 0)}
          />
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleSelectFiles(e.dataTransfer.files, files.length > 0);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-secondary-300 dark:border-secondary-700 hover:border-primary-500 p-6 text-center transition-colors"
          >
            <DocumentIcon className="h-8 w-8 mx-auto text-secondary-400 mb-2" />
            <p className="text-sm font-medium">
              {files.length > 0
                ? t(
                    `${files.length} file(s) selected — click or drop to add more`,
                    `Đã chọn ${files.length} tệp — nhấn hoặc kéo thả để thêm`
                  )
                : t('Drop one or more files here or click to select', 'Kéo thả 1 hoặc nhiều tệp vào đây hoặc nhấn để chọn')}
            </p>
            <p className="text-xs text-secondary-500 mt-1">
              {t(
                `Max ${limitLabel} per file · ${meta.remaining_slots} slot(s) remaining`,
                `Tối đa ${limitLabel} / tệp · Còn ${meta.remaining_slots} lượt gửi`
              )}
            </p>
          </div>

          {files.length > 0 && (
            <div
              data-testid="dropzone-selected-files"
              className="rounded-xl border border-secondary-200 dark:border-secondary-800 divide-y divide-secondary-100 dark:divide-secondary-800 max-h-48 overflow-y-auto"
            >
              {files.map((f, idx) => (
                <div
                  key={`${f.name}-${f.size}-${idx}`}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-secondary-900 dark:text-white truncate block">
                      {f.name}
                    </span>
                    <span className="text-[11px] text-secondary-500">
                      {ZeroKnowledgeEncryption.formatFileSize(f.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => removeFileAt(idx)}
                    aria-label={t('Remove file', 'Bỏ tệp')}
                    className="p-1 rounded text-secondary-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40"
                  >
                    <XMarkIcon className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <input
            type="text"
            data-testid="dropzone-note-input"
            value={senderNote}
            onChange={(e) => setSenderNote(e.target.value)}
            placeholder={t('Your name or short note (optional)', 'Tên của bạn hoặc ghi chú ngắn (tùy chọn)')}
            className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
          />

          {submitError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {resolveMsg(submitError, lang)}
            </div>
          )}

          <button
            type="submit"
            data-testid="dropzone-submit-btn"
            disabled={files.length === 0 || isSubmitting || meta.remaining_slots <= 0}
            className="w-full py-3 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <CloudArrowUpIcon className="h-4 w-4" />
            {isSubmitting && uploadProgress
              ? t(
                  `Encrypting & sending ${uploadProgress.current}/${uploadProgress.total}: ${uploadProgress.filename}`,
                  `Đang mã hóa & gửi ${uploadProgress.current}/${uploadProgress.total}: ${uploadProgress.filename}`
                )
              : isSubmitting
                ? t('Encrypting & Sending...', 'Đang mã hóa & gửi đi...')
                : files.length > 1
                  ? t(`Encrypt & Send ${files.length} Files`, `Mã hóa & Gửi ${files.length} Tệp An Toàn`)
                  : t('Encrypt & Send Securely', 'Mã hóa & Gửi An Toàn')}
          </button>
        </form>
      )}
    </div>
  );
};

export default SubmitDropzonePage;
