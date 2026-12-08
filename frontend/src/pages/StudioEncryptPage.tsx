import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  ClipboardDocumentIcon,
  CloudArrowUpIcon,
  DocumentIcon,
  EyeIcon,
  EyeSlashIcon,
  FolderIcon,
  KeyIcon,
  LockClosedIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import clsx from 'clsx';
import {
  FolderEncryption,
  MultiFileEncryption,
  ZeroKnowledgeEncryption,
  ZeroKnowledgeUtils,
  packZkenc,
  type EncryptionResult,
  type KeyPair,
  type SymmetricAlgorithm,
} from '../crypto';
import { ApiClient } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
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

interface EncryptOutcome {
  containerBytes: Uint8Array;
  downloadFilename: string;
  result: EncryptionResult;
  elapsedMs: number;
  generatedKemKeyPair?: KeyPair;
  generatedSignKeyPair?: KeyPair;
}

const CHUNK_THRESHOLD_BYTES = 50 * 1024 * 1024; // 50 MB

const StudioEncryptPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { lang, t } = useLanguage();
  const limits = useAppLimits();
  const localLimitLabel = formatLimitLabel(limits.localEncryptMaxMb);
  const vaultLimitLabel = formatLimitLabel(limits.serverUploadMb);
  const [selectError, setSelectError] = useState<BilingualMessage | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const pubKeyFileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [isFolderSelection, setIsFolderSelection] = useState(false);

  // Core crypto choices
  const [protectionMode, setProtectionMode] = useState<'password' | 'hybrid'>('password');
  const [algorithm, setAlgorithm] = useState<SymmetricAlgorithm>('AES-256-GCM');
  const [kdf, setKdf] = useState<'Argon2id' | 'PBKDF2' | 'Scrypt'>('Argon2id');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Hybrid key wrap (X25519 / ML-KEM-1024)
  const [kemAlgorithm, setKemAlgorithm] = useState<'Kyber1024' | 'X25519'>('Kyber1024');
  const [recipientPublicKey, setRecipientPublicKey] = useState('');
  const [ephemeralKemPair, setEphemeralKemPair] = useState<KeyPair | null>(null);

  // Optional detached digital signature
  const [enableSigning, setEnableSigning] = useState(false);
  const [signingAlgorithm, setSigningAlgorithm] = useState<'Dilithium3' | 'Dilithium5' | 'Ed25519'>('Dilithium3');
  const [ephemeralSignPair, setEphemeralSignPair] = useState<KeyPair | null>(null);

  const [isEncrypting, setIsEncrypting] = useState(false);
  const [isUploadingVault, setIsUploadingVault] = useState(false);
  const [outcome, setOutcome] = useState<EncryptOutcome | null>(null);

  const handleFilesChosen = (picked: File[], folder: boolean) => {
    setSelectError(null);
    if (picked.length === 0) return;
    const sizeErr = validateFilesAgainstLimit(
      picked,
      limits.localEncryptMaxBytes,
      limits.localEncryptMaxMb
    );
    if (sizeErr) {
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
      setSelectError(sizeErr);
      return;
    }
    setFiles(picked);
    setIsFolderSelection(folder);
    setOutcome(null);
  };

  const handleGeneratePassword = async () => {
    const generated = ZeroKnowledgeUtils.generateRandomPassword(20);
    setPassword(generated);
    setShowPassword(true);
    try {
      await navigator.clipboard.writeText(generated);
      toast.success(
        t(
          'Generated & copied 20-char password — save it before encrypting!',
          'Đã tạo & sao chép mật khẩu 20 ký tự — hãy lưu lại ngay!'
        )
      );
    } catch {
      toast.success(
        t('Generated 20-char password (shown below)', 'Đã tạo mật khẩu 20 ký tự (đang hiện bên dưới)')
      );
    }
  };

  const handleGenerateKemPair = async () => {
    try {
      const kp = await ZeroKnowledgeEncryption.generateKeyPair(kemAlgorithm);
      setEphemeralKemPair(kp);
      setRecipientPublicKey(ZeroKnowledgeEncryption.arrayBufferToBase64(kp.publicKey));
      toast.success(
        t(
          `Generated ${kemAlgorithm} keypair — save the private key to decrypt!`,
          `Đã tạo cặp khóa ${kemAlgorithm} — hãy lưu khóa bí mật để giải mã!`
        )
      );
    } catch (err) {
      toast.error(resolveMsg(toFriendlyError(err, 'key'), lang));
    }
  };

  const downloadBlob = (data: Uint8Array | string, filename: string, mime = 'application/octet-stream') => {
    const blob =
      typeof data === 'string'
        ? new Blob([data], { type: mime })
        : new Blob([data.buffer as ArrayBuffer], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleEncrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error(t('Select at least one file or folder', 'Vui lòng chọn ít nhất một tệp hoặc thư mục'));
      return;
    }

    const sizeErr = validateFilesAgainstLimit(
      files,
      limits.localEncryptMaxBytes,
      limits.localEncryptMaxMb
    );
    if (sizeErr) {
      setSelectError(sizeErr);
      return;
    }

    if (protectionMode === 'password' && password.length < 4) {
      toast.error(t('Enter a password (at least 4 characters)', 'Nhập mật khẩu (tối thiểu 4 ký tự)'));
      return;
    }

    if (protectionMode === 'hybrid' && !recipientPublicKey.trim()) {
      toast.error(
        t(
          'Paste a recipient public key or click "Generate Keypair"',
          'Dán khóa công khai người nhận hoặc nhấn "Tạo cặp khóa"'
        )
      );
      return;
    }

    setIsEncrypting(true);
    setOutcome(null);

    try {
      const t0 = performance.now();

      let signPair = ephemeralSignPair;
      if (enableSigning && (!signPair || signPair.algorithm !== signingAlgorithm)) {
        signPair = await ZeroKnowledgeEncryption.generateKeyPair(signingAlgorithm);
        setEphemeralSignPair(signPair);
      }

      const publicKeyBytes =
        protectionMode === 'hybrid'
          ? ZeroKnowledgeEncryption.base64ToArrayBuffer(recipientPublicKey.trim())
          : undefined;

      const options = {
        algorithm,
        keyDerivation: kdf,
        password: protectionMode === 'password' ? password : undefined,
        useKeyWrap: protectionMode === 'hybrid',
        keyWrapAlgorithm: protectionMode === 'hybrid' ? kemAlgorithm : undefined,
        publicKey: publicKeyBytes,
        enableSigning,
        signingAlgorithm: enableSigning ? signingAlgorithm : undefined,
        privateKey: enableSigning && signPair ? signPair.privateKey : undefined,
      };

      let result: EncryptionResult;
      if (isFolderSelection || files.some((f) => f.webkitRelativePath?.includes('/'))) {
        const folderName = files[0].webkitRelativePath?.split('/')[0] || 'folder';
        result = await FolderEncryption.encryptFolder(files, folderName, options);
      } else if (files.length > 1) {
        result = await MultiFileEncryption.encryptMultipleFiles(files, options);
      } else if (files[0].size > CHUNK_THRESHOLD_BYTES) {
        result = await ZeroKnowledgeEncryption.encryptLargeFile(files[0], options);
      } else {
        result = await ZeroKnowledgeEncryption.encryptFile(files[0], options);
      }

      // Attach signing public key for self-contained verification on decrypt
      if (enableSigning && signPair) {
        result.metadata.publicKeyId = ZeroKnowledgeEncryption.arrayBufferToBase64(signPair.publicKey);
      }

      const containerBytes = packZkenc(result.encryptedData, result.metadata);
      const baseName = result.metadata.filename || files[0].name || 'encrypted';
      const downloadFilename = baseName.endsWith('.zkenc') ? baseName : `${baseName}.zkenc`;
      const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

      setOutcome({
        containerBytes,
        downloadFilename,
        result,
        elapsedMs,
        generatedKemKeyPair: protectionMode === 'hybrid' ? ephemeralKemPair || undefined : undefined,
        generatedSignKeyPair: enableSigning ? signPair || undefined : undefined,
      });
    } catch (err) {
      toast.error(resolveMsg(toFriendlyError(err, 'encrypt'), lang));
    } finally {
      setIsEncrypting(false);
    }
  };

  const handleSaveToVault = async () => {
    if (!outcome || !isAuthenticated) return;
    // For chunked files (> 50 MB), upload the self-contained .zkenc container so chunk metadata
    // travels inside the binary header and Vault can decrypt it cleanly without HTTP header overflow.
    const uploadBytes = outcome.result.metadata.isChunked
      ? outcome.containerBytes
      : outcome.result.encryptedData;
    if (uploadBytes.byteLength > limits.serverUploadBytes) {
      toast.error(
        t(
          `Encrypted file exceeds the ${vaultLimitLabel} Vault limit. Download .zkenc locally instead.`,
          `Bản mã vượt giới hạn ${vaultLimitLabel} của Vault. Hãy tải tệp .zkenc về máy thay thế.`
        )
      );
      return;
    }
    setIsUploadingVault(true);
    try {
      const formData = new FormData();
      const encBlob = new Blob([uploadBytes.buffer as ArrayBuffer], {
        type: 'application/octet-stream',
      });
      formData.append('file', encBlob, outcome.result.metadata.filename || outcome.downloadFilename);
      formData.append(
        'encryption_data',
        JSON.stringify({
          filename: outcome.result.metadata.filename,
          original_size: outcome.result.metadata.originalSize,
          encryption_algorithm: outcome.result.metadata.algorithm,
          key_derivation_function: outcome.result.metadata.keyDerivation,
          use_key_wrap: Boolean(outcome.result.metadata.useKeyWrap || outcome.result.metadata.wrappedKey),
          key_wrap_algorithm: outcome.result.metadata.keyWrapAlgorithm,
          salt: outcome.result.metadata.salt,
          iv: outcome.result.metadata.iv,
          checksum: outcome.result.metadata.checksum,
          wrapped_key: outcome.result.metadata.wrappedKey,
          signature: outcome.result.metadata.signature,
          auth_tag: outcome.result.metadata.authTag,
          public_key_signature: outcome.result.metadata.publicKeyId,
          signature_algorithm: outcome.result.metadata.signatureAlgorithm,
        })
      );
      await ApiClient.uploadFile('/encrypted/upload', formData);
      toast.success(t('Saved encrypted ciphertext to your Vault', 'Đã lưu bản mã lên Vault của bạn'));
    } catch (err: any) {
      toast.error(resolveMsg(toFriendlyError(err, 'upload'), lang));
    } finally {
      setIsUploadingVault(false);
    }
  };

  const totalInputBytes = files.reduce((sum, f) => sum + f.size, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-secondary-900 dark:text-white">
          {t('Encrypt (.zkenc)', 'Mã hóa tệp (.zkenc)')}
        </h1>
        <p className="text-xs sm:text-sm text-secondary-500 dark:text-secondary-400 mt-0.5">
          {t(
            `Encrypt locally in browser · max ${localLimitLabel} (${vaultLimitLabel} to Vault).`,
            `Mã hóa tại trình duyệt · tối đa ${localLimitLabel} (${vaultLimitLabel} lên Vault).`
          )}
        </p>
      </div>

      <form onSubmit={handleEncrypt} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: File drop & options */}
        <div className="lg:col-span-7 space-y-5">
          {/* File / Folder Selector */}
          <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary-500 dark:text-secondary-400">
                1. {t('Select Input', 'Chọn dữ liệu')}
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800"
                >
                  <DocumentIcon className="h-4 w-4" />
                  {t('Choose Files', 'Chọn Tệp')}
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800"
                >
                  <FolderIcon className="h-4 w-4" />
                  {t('Choose Folder', 'Chọn Thư mục')}
                </button>
              </div>
            </div>

            <input
              ref={fileInputRef}
              data-testid="encrypt-file-input"
              type="file"
              multiple
              className="hidden"
              onChange={(e) => handleFilesChosen(Array.from(e.target.files || []), false)}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              className="hidden"
              onChange={(e) => handleFilesChosen(Array.from(e.target.files || []), true)}
            />

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilesChosen(Array.from(e.dataTransfer.files || []), false);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-lg border-2 border-dashed border-secondary-300 dark:border-secondary-700 hover:border-primary-500 p-6 text-center transition-colors"
            >
              {files.length === 0 ? (
                <div className="space-y-1">
                  <LockClosedIcon className="h-8 w-8 mx-auto text-secondary-400" />
                  <p className="text-sm font-medium">
                    {t('Drop files here or click to browse', 'Kéo thả tệp vào đây hoặc nhấn để chọn')}
                  </p>
                  <p className="text-xs text-secondary-500">
                    {t(
                      `File or folder · Local max ${localLimitLabel} · Vault max ${vaultLimitLabel} (auto-measured)`,
                      `Tệp hoặc thư mục · Cục bộ tối đa ${localLimitLabel} · Vault tối đa ${vaultLimitLabel} (tự đo)`
                    )}
                  </p>
                </div>
              ) : (
                <div className="text-left space-y-1.5">
                  <div className="text-sm font-semibold text-primary-600 dark:text-primary-400">
                    {files.length} {t('file(s) selected', 'tệp đã chọn')} ·{' '}
                    {ZeroKnowledgeEncryption.formatFileSize(totalInputBytes)}
                  </div>
                  <ul className="text-xs text-secondary-600 dark:text-secondary-400 max-h-24 overflow-y-auto space-y-0.5">
                    {files.slice(0, 6).map((f, idx) => (
                      <li key={`${f.name}-${idx}`} className="truncate">
                        • {f.webkitRelativePath || f.name} ({ZeroKnowledgeEncryption.formatFileSize(f.size)})
                      </li>
                    ))}
                    {files.length > 6 && (
                      <li>... +{files.length - 6} {t('more', 'tệp nữa')}</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
            {selectError && (
              <div
                data-testid="encrypt-size-error"
                className="mt-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300"
              >
                {resolveMsg(selectError, lang)}
              </div>
            )}
          </div>

          {/* Protection Mode & Algorithms */}
          <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary-500 dark:text-secondary-400">
              2. {t('Encryption Settings', 'Cấu hình mật mã')}
            </h2>

            {/* Mode switcher */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="mode-password"
                onClick={() => setProtectionMode('password')}
                className={clsx(
                  'px-3 py-2.5 rounded-lg border text-sm font-medium text-left transition-colors',
                  protectionMode === 'password'
                    ? 'border-primary-600 bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300'
                    : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                )}
              >
                <div className="font-semibold">{t('Password (KDF)', 'Mật khẩu (KDF)')}</div>
                <div className="text-xs opacity-80">Argon2id / PBKDF2 / Scrypt</div>
              </button>
              <button
                type="button"
                data-testid="mode-hybrid"
                onClick={() => setProtectionMode('hybrid')}
                className={clsx(
                  'px-3 py-2.5 rounded-lg border text-sm font-medium text-left transition-colors',
                  protectionMode === 'hybrid'
                    ? 'border-primary-600 bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300'
                    : 'border-secondary-200 dark:border-secondary-700 hover:bg-secondary-50 dark:hover:bg-secondary-800'
                )}
              >
                <div className="font-semibold flex items-center gap-1">
                  <SparklesIcon className="h-4 w-4" />
                  {t('Post-Quantum Hybrid', 'Mã hóa Lai PQC')}
                </div>
                <div className="text-xs opacity-80">ML-KEM-1024 (FIPS 203) / X25519</div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  {t('Symmetric AEAD Cipher', 'Thuật toán đối xứng AEAD')}
                </label>
                <select
                  data-testid="cipher-select"
                  value={algorithm}
                  onChange={(e) => setAlgorithm(e.target.value as SymmetricAlgorithm)}
                  className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
                >
                  <option value="AES-256-GCM">AES-256-GCM (WebCrypto Hardware)</option>
                  <option value="XChaCha20-Poly1305">XChaCha20-Poly1305 (192-bit nonce)</option>
                  <option value="Camellia-CTR-HMAC">Camellia-CTR-HMAC (Encrypt-then-MAC)</option>
                </select>
              </div>

              {protectionMode === 'password' ? (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    {t('Key Derivation Function', 'Hàm dẫn xuất khóa (KDF)')}
                  </label>
                  <select
                    data-testid="kdf-select"
                    value={kdf}
                    onChange={(e) => setKdf(e.target.value as 'Argon2id' | 'PBKDF2' | 'Scrypt')}
                    className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
                  >
                    <option value="Argon2id">Argon2id (OWASP RFC 9106)</option>
                    <option value="PBKDF2">PBKDF2-HMAC-SHA256 (100k iter)</option>
                    <option value="Scrypt">Scrypt (N=16384)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    {t('Key Encapsulation (KEM)', 'Đóng gói khóa (KEM)')}
                  </label>
                  <select
                    data-testid="kem-select"
                    value={kemAlgorithm}
                    onChange={(e) => {
                      setKemAlgorithm(e.target.value as 'Kyber1024' | 'X25519');
                      setEphemeralKemPair(null);
                      setRecipientPublicKey('');
                    }}
                    className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
                  >
                    <option value="Kyber1024">ML-KEM-1024 / Kyber1024 (NIST FIPS 203 — Post-Quantum)</option>
                    <option value="X25519">X25519 ECDH (Classical)</option>
                  </select>
                </div>
              )}
            </div>

            {protectionMode === 'password' ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold">
                    {t('Encryption Password', 'Mật khẩu mã hóa')}
                  </label>
                  <div className="flex items-center gap-3">
                    {password && (
                      <button
                        type="button"
                        data-testid="copy-encrypt-password-btn"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(password);
                            toast.success(t('Password copied!', 'Đã sao chép mật khẩu!'));
                          } catch {
                            toast.error(t('Could not copy automatically', 'Không tự sao chép được'));
                          }
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                      >
                        <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                        {t('Copy', 'Sao chép')}
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="generate-password-btn"
                      onClick={handleGeneratePassword}
                      className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
                    >
                      {t('Generate strong password', 'Sinh mật khẩu mạnh')}
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <input
                    data-testid="encrypt-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('Enter password (never sent to any server)', 'Nhập mật khẩu (không gửi lên server)')}
                    className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 pl-3 pr-10 py-2 text-sm font-mono"
                  />
                  <button
                    type="button"
                    data-testid="toggle-encrypt-password-visibility"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200"
                  >
                    {showPassword ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold">
                      {t('Recipient Public Key (Base64)', 'Khóa công khai người nhận (Base64)')}
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        ref={pubKeyFileInputRef}
                        type="file"
                        accept=".key,.pem,.txt,.b64,*/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          if (f.size > 256 * 1024) {
                            toast.error(t('Key file is too large (max 256 KB).', 'Tệp khóa quá lớn (tối đa 256 KB).'));
                            e.target.value = '';
                            return;
                          }
                          const txt = (await f.text()).trim();
                          if (txt) {
                            setRecipientPublicKey(txt);
                            setEphemeralKemPair(null);
                          }
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => pubKeyFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-secondary-600 dark:text-secondary-300 hover:text-primary-600 dark:hover:text-primary-400"
                      >
                        <ArrowUpTrayIcon className="h-3.5 w-3.5" />
                        {t('Import key', 'Nhập tệp khóa')}
                      </button>
                      <button
                        type="button"
                        data-testid="generate-kem-btn"
                        onClick={handleGenerateKemPair}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline"
                      >
                        <KeyIcon className="h-3.5 w-3.5" />
                        {t(`Generate ${kemAlgorithm} Keypair`, `Tạo cặp khóa ${kemAlgorithm}`)}
                      </button>
                    </div>
                  </div>
                  <textarea
                    data-testid="recipient-pubkey-input"
                    rows={3}
                    value={recipientPublicKey}
                    onChange={(e) => setRecipientPublicKey(e.target.value)}
                    placeholder={t('Paste Base64 public key or click Generate above', 'Dán khóa công khai Base64 hoặc nhấn Tạo cặp khóa ở trên')}
                    className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-xs font-mono"
                  />
                </div>

                {ephemeralKemPair && (
                  <div
                    data-testid="ephemeral-kem-privkey-box"
                    className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        {t(
                          `Generated ${ephemeralKemPair.algorithm} Private Key (${ephemeralKemPair.privateKey.byteLength} B) — save now to decrypt!`,
                          `Khóa bí mật ${ephemeralKemPair.algorithm} vừa tạo (${ephemeralKemPair.privateKey.byteLength} B) — lưu lại để giải mã!`
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(
                              ZeroKnowledgeEncryption.arrayBufferToBase64(ephemeralKemPair.privateKey)
                            );
                            toast.success(t('Private key copied!', 'Đã sao chép khóa bí mật!'));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-secondary-800 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                        >
                          <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                          {t('Copy', 'Sao chép')}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadBlob(
                              ZeroKnowledgeEncryption.arrayBufferToBase64(ephemeralKemPair.privateKey),
                              `${ephemeralKemPair.algorithm}_private_key.txt`,
                              'text/plain'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                        >
                          <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                          {t('Save .txt', 'Lưu file khóa')}
                        </button>
                      </div>
                    </div>
                    <textarea
                      readOnly
                      rows={2}
                      value={ZeroKnowledgeEncryption.arrayBufferToBase64(ephemeralKemPair.privateKey)}
                      className="w-full rounded border border-amber-200 dark:border-amber-800 bg-white dark:bg-secondary-950 p-2 font-mono text-[11px]"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Detached PQC Signature toggle */}
            <div className="pt-2 border-t border-secondary-100 dark:border-secondary-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  data-testid="enable-signing-checkbox"
                  type="checkbox"
                  checked={enableSigning}
                  onChange={(e) => setEnableSigning(e.target.checked)}
                  className="rounded border-secondary-300 text-primary-600 focus:ring-primary-500"
                />
                <span>{t('Attach Detached Digital Signature', 'Đính kèm Chữ ký số tách biệt')}</span>
              </label>

              {enableSigning && (
                <select
                  data-testid="sig-algo-select"
                  value={signingAlgorithm}
                  onChange={(e) => {
                    setSigningAlgorithm(e.target.value as 'Dilithium3' | 'Dilithium5' | 'Ed25519');
                    setEphemeralSignPair(null);
                  }}
                  className="rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-2.5 py-1.5 text-xs"
                >
                  <option value="Dilithium3">ML-DSA-65 / Dilithium3 (NIST FIPS 204)</option>
                  <option value="Dilithium5">ML-DSA-87 / Dilithium5 (NIST FIPS 204)</option>
                  <option value="Ed25519">Ed25519 (Classical)</option>
                </select>
              )}
            </div>

            <button
              type="submit"
              data-testid="encrypt-submit-btn"
              disabled={isEncrypting || files.length === 0}
              className="w-full py-2.5 px-4 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <LockClosedIcon className="h-4 w-4" />
              {isEncrypting
                ? t('Encrypting locally...', 'Đang mã hóa cục bộ...')
                : t('Encrypt to .zkenc Container', 'Mã hóa thành tệp .zkenc')}
            </button>
          </div>
        </div>

        {/* Right: Output & Metrics Panel */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-secondary-500 dark:text-secondary-400 mb-3">
              3. {t('Encrypted Output', 'Kết quả mã hóa')}
            </h2>

            {!outcome ? (
              <div className="py-10 text-center text-sm text-secondary-500 dark:text-secondary-400 space-y-2">
                <ShieldCheckIcon className="h-10 w-10 mx-auto text-secondary-300 dark:text-secondary-700" />
                <p>
                  {t(
                    'Your self-contained .zkenc v1 file and cryptographic metrics will appear here.',
                    'Tệp .zkenc v1 tự chứa metadata và thông số mật mã sẽ hiển thị tại đây.'
                  )}
                </p>
              </div>
            ) : (
              <div data-testid="encrypt-result-card" className="space-y-4">
                <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                    {outcome.downloadFilename}
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1 grid grid-cols-2 gap-1">
                    <span>{t('Format', 'Định dạng')}: .zkenc v1</span>
                    <span>{t('Time', 'Thời gian')}: {outcome.elapsedMs} ms</span>
                    <span>
                      {t('Cipher', 'Thuật toán')}: {outcome.result.metadata.algorithm}
                    </span>
                    <span>
                      {t('Size', 'Kích thước')}: {ZeroKnowledgeEncryption.formatFileSize(outcome.containerBytes.byteLength)}
                    </span>
                    {outcome.result.metadata.keyWrapAlgorithm && (
                      <span>KEM: {outcome.result.metadata.keyWrapAlgorithm}</span>
                    )}
                    {outcome.result.metadata.signatureAlgorithm && (
                      <span>{t('Signed', 'Chữ ký')}: {outcome.result.metadata.signatureAlgorithm}</span>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    data-testid="download-zkenc-btn"
                    onClick={() => downloadBlob(outcome.containerBytes, outcome.downloadFilename)}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    <ArrowDownTrayIcon className="h-4 w-4" />
                    {t('Download .zkenc File', 'Tải xuống tệp .zkenc')}
                  </button>

                  {outcome.generatedKemKeyPair && (
                    <button
                      type="button"
                      data-testid="download-kem-privkey-btn"
                      onClick={() =>
                        downloadBlob(
                          ZeroKnowledgeEncryption.arrayBufferToBase64(outcome.generatedKemKeyPair!.privateKey),
                          `${outcome.generatedKemKeyPair!.algorithm}_private_key.txt`,
                          'text/plain'
                        )
                      }
                      className="w-full py-2 px-4 rounded-lg border border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <KeyIcon className="h-4 w-4" />
                      {t(
                        `Save ${outcome.generatedKemKeyPair.algorithm} Private Key (Required to Decrypt!)`,
                        `Lưu Khóa bí mật ${outcome.generatedKemKeyPair.algorithm} (Bắt buộc để giải mã!)`
                      )}
                    </button>
                  )}

                  {(() => {
                    const vaultPayloadBytes = outcome.result.metadata.isChunked
                      ? outcome.containerBytes.byteLength
                      : outcome.result.encryptedData.byteLength;
                    const exceedsVault = vaultPayloadBytes > limits.serverUploadBytes;
                    if (!isAuthenticated) {
                      return (
                        <Link
                          to="/login"
                          data-testid="login-to-save-vault-link"
                          className="w-full py-2 px-4 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-700 dark:text-secondary-200 text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <CloudArrowUpIcon className="h-4 w-4" />
                          {t(
                            `Sign in to save to Vault (up to ${vaultLimitLabel})`,
                            `Đăng nhập để lưu vào Kho Vault (tối đa ${vaultLimitLabel})`
                          )}
                        </Link>
                      );
                    }
                    return (
                      <div className="space-y-1">
                        <button
                          type="button"
                          data-testid="save-to-vault-btn"
                          disabled={isUploadingVault || exceedsVault}
                          onClick={handleSaveToVault}
                          className="w-full py-2 px-4 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <CloudArrowUpIcon className="h-4 w-4" />
                          {isUploadingVault
                            ? t('Uploading ciphertext...', 'Đang tải bản mã lên...')
                            : exceedsVault
                              ? t(`Exceeds ${vaultLimitLabel} Vault limit`, `Vượt quá giới hạn ${vaultLimitLabel} của Vault`)
                              : t('Save Encrypted Copy to Self-Hosted Vault', 'Lưu bản mã lên Kho Vault')}
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {outcome.generatedKemKeyPair && (
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-secondary-700 dark:text-secondary-300">
                      {t('Generated Private Key (Base64 — copy or download):', 'Khóa bí mật vừa tạo (Base64 — sao chép hoặc tải về):')}
                    </div>
                    <textarea
                      readOnly
                      data-testid="generated-kem-privkey-text"
                      rows={2}
                      value={ZeroKnowledgeEncryption.arrayBufferToBase64(
                        outcome.generatedKemKeyPair.privateKey
                      )}
                      className="w-full rounded border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-950 p-2 font-mono text-[11px]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default StudioEncryptPage;
