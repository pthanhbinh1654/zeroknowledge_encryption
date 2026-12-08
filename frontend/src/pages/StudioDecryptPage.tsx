import React, { useRef, useState } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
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

const StudioDecryptPage: React.FC = () => {
  const { lang, t } = useLanguage();
  const limits = useAppLimits();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const keyFileInputRef = useRef<HTMLInputElement>(null);

  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [inspection, setInspection] = useState<ZkencInspection | null>(null);
  const [inspectError, setInspectError] = useState<BilingualMessage | null>(null);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [privateKey, setPrivateKey] = useState('');
  const [importedKeyName, setImportedKeyName] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<BilingualMessage | null>(null);
  const [decrypted, setDecrypted] = useState<{
    result: DecryptionResult;
    elapsedMs: number;
  } | null>(null);

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setDecrypted(null);
    setInspectError(null);
    setDecryptError(null);
    const limitError = validateFilesAgainstLimit(
      [file],
      limits.localEncryptMaxBytes,
      limits.localEncryptMaxMb
    );
    if (limitError) {
      setRawBytes(null);
      setInspection(null);
      setInspectError(limitError);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = inspectZkenc(bytes);
      setRawBytes(bytes);
      setInspection(info);
    } catch (err) {
      setRawBytes(null);
      setInspection(null);
      setInspectError(toFriendlyError(err, 'general'));
    }
  };

  const handleImportKeyFile = async (file: File | undefined) => {
    if (!file) return;
    setDecryptError(null);
    if (file.size > 256 * 1024) {
      setDecryptError(
        msg(
          'Key file is too large (max 256 KB). Please select a valid .key, .pem, or .txt key file.',
          'Tệp khóa quá lớn (tối đa 256 KB). Vui lòng chọn đúng tệp khóa .key, .pem hoặc .txt.'
        )
      );
      if (keyFileInputRef.current) keyFileInputRef.current.value = '';
      return;
    }
    try {
      const text = (await file.text()).trim();
      if (!text) {
        setDecryptError(msg('The selected key file is empty.', 'Tệp khóa bạn chọn đang trống.'));
        return;
      }
      setPrivateKey(text);
      setImportedKeyName(file.name);
    } catch {
      setDecryptError(msg('Could not read the key file.', 'Không thể đọc tệp khóa này.'));
    } finally {
      if (keyFileInputRef.current) keyFileInputRef.current.value = '';
    }
  };

  const handleDecrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawBytes || !inspection) return;

    if (inspection.requiresPrivateKey && !privateKey.trim()) {
      setDecryptError(msg('Please enter your private key.', 'Vui lòng nhập khóa bí mật.'));
      return;
    }
    if (!inspection.requiresPrivateKey && !password) {
      setDecryptError(msg('Please enter the password.', 'Vui lòng nhập mật khẩu giải mã.'));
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
    } catch (err) {
      // Single inline error only (no duplicate toast) — updates live with EN/VI
      setDecryptError(toFriendlyError(err, 'decrypt'));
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
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-secondary-900 dark:text-white">
          {t('Decrypt & Inspect (.zkenc)', 'Giải mã & Kiểm tra (.zkenc)')}
        </h1>
        <p className="text-xs sm:text-sm text-secondary-500 dark:text-secondary-400 mt-0.5">
          {t(
            `Drop a .zkenc file to inspect header and decrypt locally (up to ${formatLimitLabel(limits.localEncryptMaxMb)}).`,
            `Kéo thả tệp .zkenc để đọc header và giải mã tại máy (tối đa ${formatLimitLabel(limits.localEncryptMaxMb)}).`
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
                <span>{resolveMsg(inspectError, lang)}</span>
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
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold">
                      {t(
                        `Recipient ${inspection.keyWrapAlgorithm || 'Hybrid'} Private Key (Base64)`,
                        `Khóa bí mật ${inspection.keyWrapAlgorithm || 'Hybrid'} (Base64)`
                      )}
                    </label>
                    <div className="flex items-center gap-2">
                      {importedKeyName && (
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate max-w-[160px]">
                          {importedKeyName}
                        </span>
                      )}
                      <input
                        ref={keyFileInputRef}
                        data-testid="decrypt-privkey-file-input"
                        type="file"
                        accept=".key,.pem,.txt,.b64,*/*"
                        className="hidden"
                        onChange={(e) => handleImportKeyFile(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        data-testid="import-privkey-btn"
                        onClick={() => keyFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300 hover:bg-primary-100 dark:hover:bg-primary-900/60 text-[11px] font-semibold"
                      >
                        <ArrowUpTrayIcon className="h-3.5 w-3.5" />
                        {t('Import key file', 'Nhập tệp khóa')}
                      </button>
                    </div>
                  </div>
                  <textarea
                    data-testid="decrypt-privkey-input"
                    rows={3}
                    value={privateKey}
                    onChange={(e) => {
                      setPrivateKey(e.target.value);
                      setImportedKeyName(null);
                      if (decryptError) setDecryptError(null);
                    }}
                    placeholder={t('Paste Base64 private key or import a .key / .txt file above', 'Dán khóa bí mật Base64 hoặc bấm "Nhập tệp khóa" ở trên')}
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
                  <span>{resolveMsg(decryptError, lang)}</span>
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
                    'Decrypted file and integrity check will appear here.',
                    'Tệp gốc và kết quả kiểm tra sẽ hiển thị tại đây.'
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
