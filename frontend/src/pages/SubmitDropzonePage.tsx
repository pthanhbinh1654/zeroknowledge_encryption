import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckBadgeIcon,
  CloudArrowUpIcon,
  DocumentIcon,
  ShieldCheckIcon,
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
  const [file, setFile] = useState<File | null>(null);
  const [senderNote, setSenderNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);

  const limitLabel = formatLimitLabel(limits.serverUploadMb);

  const handleSelectFile = (picked: File | null) => {
    setSubmitError(null);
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
      setSubmitError(sizeErr);
      return;
    }
    setFile(picked);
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
    if (!meta || !file || !requestId) return;
    setSubmitError(null);

    const sizeErr = validateFilesAgainstLimit(
      [file],
      limits.serverUploadBytes,
      limits.serverUploadMb
    );
    if (sizeErr) {
      setSubmitError(sizeErr);
      return;
    }

    setIsSubmitting(true);
    try {
      const rawBytes = new Uint8Array(await file.arrayBuffer());
      const recipientPub = ZeroKnowledgeEncryption.base64ToArrayBuffer(meta.public_key_b64);

      // Encrypt invisibly with recipient's Post-Quantum ML-KEM-1024 public key
      const encrypted = await ZeroKnowledgeEncryption.encrypt(rawBytes, {
        algorithm: 'AES-256-GCM',
        keyDerivation: 'Argon2id',
        useKeyWrap: true,
        keyWrapAlgorithm: meta.kem_algorithm,
        publicKey: recipientPub,
      });
      encrypted.metadata.filename = file.name;

      const formData = new FormData();
      formData.append(
        'file',
        new Blob([encrypted.encryptedData.buffer as ArrayBuffer], {
          type: 'application/octet-stream',
        }),
        `${file.name}.enc`
      );
      formData.append('metadata_json', JSON.stringify(encrypted.metadata));
      formData.append('sender_note', senderNote.trim());

      await apiClient.post(`/handoff/requests/${requestId}/submit`, formData);
      setMeta((prev) =>
        prev ? { ...prev, remaining_slots: Math.max(0, prev.remaining_slots - 1) } : prev
      );
      setSubmittedOk(true);
      setFile(null);
      setSenderNote('');
    } catch (err: any) {
      setSubmitError(toFriendlyError(err, 'upload'));
    } finally {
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

      {submittedOk ? (
        <div
          data-testid="submit-success-card"
          className="p-6 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2"
        >
          <CheckBadgeIcon className="h-10 w-10 mx-auto text-emerald-600" />
          <div className="font-bold text-emerald-800 dark:text-emerald-300">
            {t('File Encrypted & Delivered Safely', 'Tệp đã được mã hóa & gửi an toàn')}
          </div>
          <p className="text-xs text-emerald-700 dark:text-emerald-400">
            {t(
              'Your file was encrypted inside your browser before uploading. Only the requester can unlock it.',
              'Tệp của bạn đã được mã hóa ngay trên trình duyệt trước khi gửi. Chỉ người tạo link mới mở được.'
            )}
          </p>
          {meta.remaining_slots > 0 && (
            <button
              type="button"
              onClick={() => setSubmittedOk(false)}
              className="mt-2 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline"
            >
              {t('Send another file', 'Gửi thêm tệp khác')}
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            ref={fileInputRef}
            data-testid="dropzone-file-input"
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
                <div className="font-semibold text-primary-600 dark:text-primary-400">{file.name}</div>
                <div className="text-xs text-secondary-500">
                  {ZeroKnowledgeEncryption.formatFileSize(file.size)}
                </div>
              </div>
            ) : (
              <div>
                <p className="text-sm font-medium">
                  {t('Drop your file here or click to select', 'Kéo thả tệp vào đây hoặc nhấn để chọn')}
                </p>
                <p className="text-xs text-secondary-500 mt-1">
                  {t(
                    `Max ${limitLabel} per file · ${meta.remaining_slots} slot(s) remaining`,
                    `Tối đa ${limitLabel} / tệp · Còn ${meta.remaining_slots} lượt gửi`
                  )}
                </p>
              </div>
            )}
          </div>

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
            disabled={!file || isSubmitting || meta.remaining_slots <= 0}
            className="w-full py-3 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <CloudArrowUpIcon className="h-4 w-4" />
            {isSubmitting
              ? t('Encrypting & Sending...', 'Đang mã hóa & gửi đi...')
              : t('Encrypt & Send Securely', 'Mã hóa & Gửi An Toàn')}
          </button>
        </form>
      )}
    </div>
  );
};

export default SubmitDropzonePage;
