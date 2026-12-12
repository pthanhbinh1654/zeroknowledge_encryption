import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ClipboardDocumentIcon,
  InboxArrowDownIcon,
  KeyIcon,
  ShieldCheckIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { ZeroKnowledgeEncryption, type FileMetadata } from '../crypto';
import { apiClient } from '../lib/api';
import { useLanguage } from '../contexts/LanguageContext';
import { resolveMsg, toFriendlyError } from '../utils/userFeedback';

interface SavedRequestDropzone {
  requestId: string;
  title: string;
  kemAlgorithm: 'Kyber1024' | 'X25519';
  ownerToken: string;
  privateKeyB64: string;
  shareUrl: string;
  createdAt: string;
}

interface ReceivedSubmission {
  submission_id: string;
  filename: string;
  original_size: number;
  encrypted_size: number;
  sender_note: string;
  metadata: FileMetadata;
  received_at: string;
}

const STORAGE_KEY = 'zk_handoff_dropzones_v1';

function loadSavedDropzones(): SavedRequestDropzone[] {
  try {
    // Store ML-KEM-1024 private keys in sessionStorage only (auto-wiped when browser closes)
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as SavedRequestDropzone[];
    // Cleanly migrate and wipe any legacy localStorage copy
    const legacy = localStorage.getItem(STORAGE_KEY);
    if (legacy) {
      sessionStorage.setItem(STORAGE_KEY, legacy);
      localStorage.removeItem(STORAGE_KEY);
      return JSON.parse(legacy) as SavedRequestDropzone[];
    }
    return [];
  } catch {
    return [];
  }
}

const RequestDropzonePage: React.FC = () => {
  const { lang, t } = useLanguage();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [maxFiles, setMaxFiles] = useState(5);
  const [isCreating, setIsCreating] = useState(false);

  const [dropzones, setDropzones] = useState<SavedRequestDropzone[]>(() => loadSavedDropzones());
  const [activeId, setActiveId] = useState<string>(() => loadSavedDropzones()[0]?.requestId || '');
  const [submissions, setSubmissions] = useState<ReceivedSubmission[]>([]);
  const [isLoadingInbox, setIsLoadingInbox] = useState(false);
  const [inboxError, setInboxError] = useState<{ detail?: string } | null>(null);
  const [decryptingSubId, setDecryptingSubId] = useState<string | null>(null);
  const [decryptedSubs, setDecryptedSubs] = useState<
    Record<string, { data: Uint8Array; filename: string }>
  >({});

  const activeDropzone = dropzones.find((d) => d.requestId === activeId) || null;

  const saveDropzones = (next: SavedRequestDropzone[]) => {
    setDropzones(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore quota errors
    }
  };

  const fetchInbox = useCallback(async (dz: SavedRequestDropzone | null) => {
    if (!dz) {
      setSubmissions([]);
      setInboxError(null);
      return;
    }
    setIsLoadingInbox(true);
    setInboxError(null);
    try {
      const res = await apiClient.get<{ submissions: ReceivedSubmission[] }>(
        `/handoff/requests/${dz.requestId}/submissions`,
        { headers: { 'X-Owner-Token': dz.ownerToken } }
      );
      setSubmissions(res.data.submissions || []);
    } catch (err: any) {
      setSubmissions([]);
      setInboxError({ detail: err?.response?.data?.detail });
    } finally {
      setIsLoadingInbox(false);
    }
  }, []);

  useEffect(() => {
    fetchInbox(activeDropzone);
  }, [activeDropzone, fetchInbox]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      toast.error(t('Enter a title (e.g. "ID Card & Signed Contract")', 'Nhập tiêu đề (vd: "Gửi ảnh CCCD & Hợp đồng")'));
      return;
    }

    setIsCreating(true);
    try {
      // Automatically generate real Post-Quantum ML-KEM-1024 keypair locally
      const kp = await ZeroKnowledgeEncryption.generateKeyPair('Kyber1024');
      const publicKeyB64 = ZeroKnowledgeEncryption.arrayBufferToBase64(kp.publicKey);
      const privateKeyB64 = ZeroKnowledgeEncryption.arrayBufferToBase64(kp.privateKey);

      const res = await apiClient.post<{
        request_id: string;
        owner_token: string;
        expires_at: string;
      }>('/handoff/requests', {
        title: title.trim(),
        description: description.trim(),
        kem_algorithm: 'Kyber1024',
        public_key_b64: publicKeyB64,
        ttl_hours: 72,
        max_files: maxFiles,
      });

      const base = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, '');
      const shareUrl = `${base}/r/${res.data.request_id}`;

      const entry: SavedRequestDropzone = {
        requestId: res.data.request_id,
        title: title.trim(),
        kemAlgorithm: 'Kyber1024',
        ownerToken: res.data.owner_token,
        privateKeyB64,
        shareUrl,
        createdAt: new Date().toISOString(),
      };

      const next = [entry, ...dropzones];
      saveDropzones(next);
      setActiveId(entry.requestId);
      setTitle('');
      setDescription('');
      toast.success(
        t(
          'Post-Quantum Receive Link created! Share it with anyone.',
          'Đã tạo Link Nhận Tài Liệu Kháng Lượng Tử! Bạn có thể gửi ngay.'
        )
      );
    } catch (err: any) {
      toast.error(resolveMsg(toFriendlyError(err, 'upload'), lang));
    } finally {
      setIsCreating(false);
    }
  };

  const handleDecryptSubmission = async (sub: ReceivedSubmission) => {
    if (!activeDropzone) return;
    setDecryptingSubId(sub.submission_id);
    try {
      const res = await apiClient.get<ArrayBuffer>(
        `/handoff/requests/${activeDropzone.requestId}/submissions/${sub.submission_id}/download`,
        {
          responseType: 'arraybuffer',
          headers: { 'X-Owner-Token': activeDropzone.ownerToken },
        }
      );
      const ciphertext = new Uint8Array(res.data);
      const privateKeyBytes = ZeroKnowledgeEncryption.base64ToArrayBuffer(
        activeDropzone.privateKeyB64
      );
      const decrypted = await ZeroKnowledgeEncryption.decrypt(
        ciphertext,
        sub.metadata,
        undefined,
        privateKeyBytes
      );

      // Store verified plaintext in memory — only save to disk when user explicitly clicks Download
      setDecryptedSubs((prev) => ({
        ...prev,
        [sub.submission_id]: {
          data: decrypted.decryptedData,
          filename: sub.filename,
        },
      }));
    } catch (err) {
      toast.error(resolveMsg(toFriendlyError(err, 'decrypt'), lang));
    } finally {
      setDecryptingSubId(null);
    }
  };

  const handleSaveDecryptedSub = (subId: string) => {
    const ready = decryptedSubs[subId];
    if (!ready) return;
    const blob = new Blob([ready.data.buffer as ArrayBuffer], {
      type: 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = ready.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDeleteSubmission = async (submissionId: string) => {
    if (!activeDropzone) return;
    try {
      await apiClient.delete(
        `/handoff/requests/${activeDropzone.requestId}/submissions/${submissionId}`,
        { headers: { 'X-Owner-Token': activeDropzone.ownerToken } }
      );
      setSubmissions((prev) => prev.filter((s) => s.submission_id !== submissionId));
      toast.success(t('Deleted from server', 'Đã xóa vĩnh viễn khỏi server'));
    } catch {
      toast.error(t('Delete failed', 'Xóa thất bại'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          {t('Request Files', 'Tạo link nhận tệp')}
        </h1>
        <p className="text-xs sm:text-sm text-secondary-500 dark:text-secondary-400 mt-0.5">
          {t(
            'Send 1 upload link · files auto-encrypt for you only.',
            'Gửi 1 đường link · tệp tự mã hóa riêng cho bạn trước khi tải lên.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Create new receive link */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 font-semibold">
            <InboxArrowDownIcon className="h-5 w-5 text-primary-600" />
            <span>{t('Create New Receive Link', 'Tạo Link Nhận Mới')}</span>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              {t('What are you requesting?', 'Bạn cần nhận tài liệu gì?')}
            </label>
            <input
              type="text"
              data-testid="request-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('e.g. Onboarding ID & Tax Form', 'vd: Ảnh CCCD & Hợp đồng ký tên')}
              className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              {t('Optional instructions for sender', 'Lời nhắn cho người gửi (tùy chọn)')}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t(
                'e.g. Please upload PDF or PNG. Encrypted automatically before leaving your device.',
                'vd: Vui lòng tải lên PDF hoặc ảnh. Tệp tự động mã hóa trước khi rời khỏi máy bạn.'
              )}
              className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              {t('Max files allowed', 'Số tệp tối đa')}
            </label>
            <select
              value={maxFiles}
              onChange={(e) => setMaxFiles(Number(e.target.value))}
              className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
            >
              <option value={1}>1 {t('file', 'tệp')}</option>
              <option value={5}>5 {t('files', 'tệp')}</option>
              <option value={10}>10 {t('files', 'tệp')}</option>
            </select>
          </div>

          <button
            type="submit"
            data-testid="create-request-btn"
            disabled={isCreating}
            className="w-full py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {isCreating
              ? t('Generating ML-KEM-1024 Dropzone...', 'Đang tạo Dropzone ML-KEM-1024...')
              : t('Create Secure Receive Link', 'Tạo Link Nhận Tài Liệu Mật')}
          </button>

          <div className="text-[11px] text-secondary-500 flex items-center gap-1.5">
            <ShieldCheckIcon className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <span>{t('Key stays in this browser session only.', 'Khóa chỉ lưu trong phiên trình duyệt này.')}</span>
          </div>
        </form>

        {/* Right: Active Dropzone Share Link & Encrypted Inbox */}
        <div className="lg:col-span-7 space-y-4">
          {dropzones.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-secondary-300 dark:border-secondary-700 p-10 text-center text-sm text-secondary-500">
              {t(
                'Create your first Receive Link on the left. Incoming files encrypted for you will appear here.',
                'Tạo Link Nhận đầu tiên ở bên trái. Các tệp khách gửi vào sẽ hiển thị tại Hộp thư này.'
              )}
            </div>
          ) : (
            <>
              {/* Dropzone selector if multiple */}
              {dropzones.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {dropzones.map((dz) => (
                    <button
                      key={dz.requestId}
                      type="button"
                      onClick={() => setActiveId(dz.requestId)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border ${
                        dz.requestId === activeId
                          ? 'bg-primary-600 text-white border-primary-600'
                          : 'bg-white dark:bg-secondary-900 border-secondary-200 dark:border-secondary-700'
                      }`}
                    >
                      {dz.title}
                    </button>
                  ))}
                </div>
              )}

              {activeDropzone && (
                <div
                  data-testid="active-dropzone-card"
                  className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-base">{activeDropzone.title}</h2>
                      <div className="text-xs text-emerald-600 dark:text-emerald-400">
                        ML-KEM-1024 (NIST FIPS 203) · {t('Zero-Knowledge Inbox', 'Hộp thư Zero-Knowledge')}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="refresh-inbox-btn"
                      onClick={() => fetchInbox(activeDropzone)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-secondary-200 dark:border-secondary-700 text-xs font-semibold hover:bg-secondary-100 dark:hover:bg-secondary-800"
                    >
                      <ArrowPathIcon className="h-3.5 w-3.5" />
                      {t('Refresh Inbox', 'Làm mới')}
                    </button>
                  </div>

                  {/* Shareable client URL */}
                  <div className="flex gap-2">
                    <input
                      readOnly
                      data-testid="request-share-url"
                      value={activeDropzone.shareUrl}
                      className="flex-1 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-950 px-3 py-2 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(activeDropzone.shareUrl);
                        toast.success(t('Receive link copied!', 'Đã sao chép link nhận!'));
                      }}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <ClipboardDocumentIcon className="h-4 w-4" />
                      {t('Copy Link', 'Sao chép')}
                    </button>
                  </div>

                  {/* Submissions Inbox */}
                  <div className="pt-2 border-t border-secondary-100 dark:border-secondary-800 space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-secondary-500">
                      {t('Received Encrypted Files', 'Tệp đã nhận (mã hóa riêng cho bạn)')} ({submissions.length})
                    </div>

                    {isLoadingInbox ? (
                      <div className="text-xs text-secondary-500 py-4">{t('Checking inbox...', 'Đang kiểm tra hộp thư...')}</div>
                    ) : inboxError ? (
                      <div
                        role="alert"
                        className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300"
                      >
                        <span>
                          {inboxError.detail ||
                            t(
                              'Could not reach server to check inbox.',
                              'Không thể kết nối máy chủ để kiểm tra hộp thư.'
                            )}
                        </span>
                        <button
                          type="button"
                          onClick={() => fetchInbox(activeDropzone)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0"
                        >
                          {t('Retry', 'Thử lại')}
                        </button>
                      </div>
                    ) : submissions.length === 0 ? (
                      <div className="text-xs text-secondary-500 py-4">
                        {t(
                          'No files received yet. Send the link above to your client/teammate.',
                          'Chưa có tệp nào được gửi tới. Hãy chia sẻ đường link ở trên.'
                        )}
                      </div>
                    ) : (
                      <div data-testid="inbox-list" className="space-y-2">
                        {submissions.map((sub) => (
                          <div
                            key={sub.submission_id}
                            className="p-3 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-sm truncate">{sub.filename}</div>
                              <div className="text-xs text-secondary-500">
                                {ZeroKnowledgeEncryption.formatFileSize(sub.original_size)}
                                {sub.sender_note ? ` · "${sub.sender_note}"` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {decryptedSubs[sub.submission_id] ? (
                                <button
                                  type="button"
                                  data-testid={`download-sub-${sub.submission_id}`}
                                  onClick={() => handleSaveDecryptedSub(sub.submission_id)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                                  {t('Download', 'Tải về')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`decrypt-sub-${sub.submission_id}`}
                                  disabled={decryptingSubId === sub.submission_id}
                                  onClick={() => handleDecryptSubmission(sub)}
                                  className="px-3 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <KeyIcon className="h-3.5 w-3.5" />
                                  {decryptingSubId === sub.submission_id
                                    ? '...'
                                    : t('Decrypt', 'Giải mã')}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteSubmission(sub.submission_id)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                title={t('Delete permanently', 'Xóa vĩnh viễn')}
                              >
                                <TrashIcon className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-secondary-100 dark:border-secondary-800 flex items-center justify-between text-xs text-secondary-500">
                    <span className="inline-flex items-center gap-1">
                      <KeyIcon className="h-3.5 w-3.5" />
                      {t('Private key stored locally in browser', 'Khóa bí mật lưu cục bộ trên trình duyệt')}
                    </span>
                    <a
                      href={activeDropzone.shareUrl}
                      className="text-primary-600 dark:text-primary-400 hover:underline font-medium"
                    >
                      {t('Preview client upload page →', 'Xem trang gửi của khách →')}
                    </a>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default RequestDropzonePage;
