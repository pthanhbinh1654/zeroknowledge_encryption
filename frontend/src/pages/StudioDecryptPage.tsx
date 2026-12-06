import React, { useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  ArrowDownTrayIcon,
  CheckBadgeIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  EyeSlashIcon,
  LockOpenIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import {
  ZeroKnowledgeEncryption,
  inspectZkenc,
  unpackZkenc,
  type DecryptionResult,
  type ZkencInspection,
} from '../crypto';
import { useLanguage } from '../contexts/LanguageContext';

const StudioDecryptPage: React.FC = () => {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [inspection, setInspection] = useState<ZkencInspection | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [privateKey, setPrivateKey] = useState('');
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decrypted, setDecrypted] = useState<{
    result: DecryptionResult;
    elapsedMs: number;
  } | null>(null);

  const formatDecryptError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message.trim() : '';
    const name = err instanceof Error ? err.name : '';
    if (
      !raw ||
      name === 'OperationError' ||
      /operationerror|decrypt|authentication tag|invalid tag|invalid key|unwrap|hmac|integrity/i.test(raw)
    ) {
      return t(
        'Wrong password or private key, or the file has been modified.',
        'Sai mật khẩu / sai khóa bí mật, hoặc tệp mã hóa đã bị thay đổi.'
      );
    }
    return raw;
  };

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setDecrypted(null);
    setInspectError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = inspectZkenc(bytes);
      setRawBytes(bytes);
      setInspection(info);
    } catch (err) {
      setRawBytes(null);
      setInspection(null);
      setInspectError(
        err instanceof Error
          ? err.message
          : t('Unrecognized encrypted file format', 'Không nhận diện được định dạng tệp mã hóa')
      );
    }
  };

  const handleDecrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawBytes || !inspection) return;

    if (inspection.requiresPrivateKey && !privateKey.trim()) {
      toast.error(t('Enter your Base64 private key', 'Vui lòng nhập khóa bí mật (Base64)'));
      return;
    }
    if (!inspection.requiresPrivateKey && !password) {
      toast.error(t('Enter the decryption password', 'Vui lòng nhập mật khẩu giải mã'));
      return;
    }

    setIsDecrypting(true);
    setDecrypted(null);
    setDecryptError(null);
    try {
      const t0 = performance.now();
      const unpacked = unpackZkenc(rawBytes);

      const privBytes = inspection.requiresPrivateKey
        ? ZeroKnowledgeEncryption.base64ToArrayBuffer(
            privateKey
              .replace(/-----BEGIN[^-]+-----/g, '')
              .replace(/-----END[^-]+-----/g, '')
              .replace(/\s+/g, '')
          )
        : undefined;

      const result = unpacked.metadata.isChunked
        ? await ZeroKnowledgeEncryption.decryptLargeFile(
            unpacked.encryptedData,
            unpacked.metadata,
            inspection.requiresPrivateKey ? undefined : password,
            privBytes
          )
        : await ZeroKnowledgeEncryption.decrypt(
            unpacked.encryptedData,
            unpacked.metadata,
            inspection.requiresPrivateKey ? undefined : password,
            privBytes
          );

      const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
      setDecrypted({ result, elapsedMs });
      toast.success(t(`Decrypted & verified in ${elapsedMs} ms`, `Đã giải mã & xác minh trong ${elapsedMs} ms`));
    } catch (err) {
      const friendly = formatDecryptError(err);
      setDecryptError(friendly);
      toast.error(friendly);
    } finally {
      setIsDecrypting(false);
    }
  };

  const triggerDownload = (data: Uint8Array, filename: string) => {
    const blob = new Blob([data.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-secondary-900 dark:text-white">
          {t('Decrypt & Inspect (.zkenc)', 'Giải mã & Kiểm tra Header (.zkenc)')}
        </h1>
        <p className="text-sm text-secondary-600 dark:text-secondary-400 mt-1">
          {t(
            'Drop any .zkenc v1 or legacy encrypted file to automatically inspect its cryptographic header, verify AEAD & Post-Quantum signatures, and recover plaintext locally.',
            'Kéo thả tệp .zkenc v1 hoặc tệp mã hóa cũ để tự động đọc header thuật toán, xác minh AEAD & chữ ký PQC, và giải mã ngay trên trình duyệt.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          {/* File Drop */}
          <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm">
            <input
              ref={fileInputRef}
              data-testid="decrypt-file-input"
              type="file"
              accept=".zkenc,.encrypted,.enc,*/*"
              className="hidden"
              onChange={(e) => handleSelectFile(e.target.files?.[0])}
            />
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleSelectFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-lg border-2 border-dashed border-secondary-300 dark:border-secondary-700 hover:border-primary-500 p-6 text-center transition-colors"
            >
              <LockOpenIcon className="h-8 w-8 mx-auto text-secondary-400 mb-2" />
              <p className="text-sm font-medium">
                {inspection
                  ? `${inspection.filename} (${inspection.format})`
                  : t('Drop a .zkenc file here or click to select', 'Kéo thả tệp .zkenc vào đây hoặc nhấn để chọn')}
              </p>
            </div>

            {inspectError && (
              <div
                data-testid="inspect-error"
                className="mt-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
              >
                <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
                <span>{inspectError}</span>
              </div>
            )}
          </div>

          {/* Auto-Detected Header Inspector + Unlock Form */}
          {inspection && (
            <form
              onSubmit={handleDecrypt}
              data-testid="decrypt-inspector-card"
              className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary-500 dark:text-secondary-400">
                  {t('Header Inspection', 'Thông tin Header')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-primary-100 text-primary-700 dark:bg-primary-950 dark:text-primary-300">
                  {inspection.format}
                </span>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-secondary-50 dark:bg-secondary-950 p-3.5 rounded-lg">
                <div>
                  <dt className="text-secondary-500">{t('Original File', 'Tên tệp gốc')}</dt>
                  <dd className="font-semibold truncate">{inspection.filename}</dd>
                </div>
                <div>
                  <dt className="text-secondary-500">{t('Cipher', 'Thuật toán')}</dt>
                  <dd className="font-semibold">{inspection.algorithm}</dd>
                </div>
                <div>
                  <dt className="text-secondary-500">{t('Protection', 'Kiểu khóa')}</dt>
                  <dd className="font-semibold">
                    {inspection.requiresPrivateKey
                      ? `Hybrid (${inspection.keyWrapAlgorithm || 'X25519'})`
                      : `Password (${inspection.keyDerivation})`}
                  </dd>
                </div>
                <div>
                  <dt className="text-secondary-500">{t('Original Size', 'Kích thước gốc')}</dt>
                  <dd className="font-semibold">
                    {ZeroKnowledgeEncryption.formatFileSize(inspection.originalSize)}
                  </dd>
                </div>
                <div>
                  <dt className="text-secondary-500">{t('Signature', 'Chữ ký số')}</dt>
                  <dd className="font-semibold">
                    {inspection.hasDetachedSignature
                      ? inspection.signatureAlgorithm
                      : t('None', 'Không')}
                  </dd>
                </div>
                <div>
                  <dt className="text-secondary-500">{t('Chunks', 'Phân đoạn')}</dt>
                  <dd className="font-semibold">{inspection.chunkCount}</dd>
                </div>
              </dl>

              {inspection.requiresPrivateKey ? (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    {t(
                      `Recipient ${inspection.keyWrapAlgorithm || 'Hybrid'} Private Key (Base64)`,
                      `Khóa bí mật ${inspection.keyWrapAlgorithm || 'Hybrid'} (Base64)`
                    )}
                  </label>
                  <textarea
                    data-testid="decrypt-privkey-input"
                    rows={3}
                    value={privateKey}
                    onChange={(e) => setPrivateKey(e.target.value)}
                    placeholder={t('Paste Base64 private key', 'Dán khóa bí mật Base64')}
                    className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-xs font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    {t('Decryption Password', 'Mật khẩu giải mã')}
                  </label>
                  <div className="relative">
                    <input
                      data-testid="decrypt-password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (decryptError) setDecryptError(null);
                      }}
                      placeholder={t('Enter password', 'Nhập mật khẩu')}
                      className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 pl-3 pr-10 py-2 text-sm"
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
              )}

              {decryptError && (
                <div
                  data-testid="decrypt-error-alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
                >
                  <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
                  <span>{decryptError}</span>
                </div>
              )}

              <button
                type="submit"
                data-testid="decrypt-submit-btn"
                disabled={isDecrypting}
                className="w-full py-2.5 px-4 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                <LockOpenIcon className="h-4 w-4" />
                {isDecrypting
                  ? t('Decrypting & Verifying...', 'Đang giải mã & xác minh...')
                  : t('Decrypt & Verify Integrity', 'Giải mã & Xác minh toàn vẹn')}
              </button>
            </form>
          )}
        </div>

        {/* Right: Decrypted Output */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary-500 dark:text-secondary-400 mb-3">
              {t('Recovered Plaintext', 'Dữ liệu đã giải mã')}
            </h2>

            {!decrypted ? (
              <div className="py-10 text-center text-sm text-secondary-500 space-y-2">
                <ShieldCheckIcon className="h-10 w-10 mx-auto text-secondary-300 dark:text-secondary-700" />
                <p>
                  {t(
                    'AEAD tag, SHA-256 checksum, and detached signature status will be verified before download.',
                    'Thẻ xác thực AEAD, SHA-256 và chữ ký số sẽ được kiểm tra trước khi tải về.'
                  )}
                </p>
              </div>
            ) : (
              <div data-testid="decrypt-result-card" className="space-y-4">
                <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckBadgeIcon className="h-5 w-5" />
                    <span>
                      {t('Integrity & Authenticity Verified', 'Toàn vẹn & Chữ ký đã xác minh')}
                    </span>
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">
                    {decrypted.result.metadata.filename} ·{' '}
                    {ZeroKnowledgeEncryption.formatFileSize(decrypted.result.decryptedData.byteLength)} ·{' '}
                    {decrypted.elapsedMs} ms
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="download-decrypted-btn"
                  onClick={() =>
                    triggerDownload(
                      decrypted.result.decryptedData,
                      decrypted.result.metadata.filename || 'decrypted_file'
                    )
                  }
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  {t('Download Recovered File', 'Tải xuống tệp gốc')}
                </button>

                {decrypted.result.files && decrypted.result.files.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-secondary-200 dark:border-secondary-800">
                    <div className="text-xs font-semibold text-secondary-600 dark:text-secondary-400">
                      {t('Extracted Archive Contents', 'Các tệp bên trong gói ZIP')} ({decrypted.result.files.length})
                    </div>
                    <ul className="max-h-48 overflow-y-auto space-y-1 text-xs">
                      {decrypted.result.files.map((f, idx) => (
                        <li
                          key={`${f.name}-${idx}`}
                          className="flex items-center justify-between gap-2 p-1.5 rounded bg-secondary-50 dark:bg-secondary-950"
                        >
                          <span className="truncate">{f.name}</span>
                          <button
                            type="button"
                            onClick={async () =>
                              triggerDownload(new Uint8Array(await f.arrayBuffer()), f.name.split('/').pop() || f.name)
                            }
                            className="text-primary-600 dark:text-primary-400 font-semibold shrink-0 hover:underline"
                          >
                            {t('Save', 'Lưu')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudioDecryptPage;
