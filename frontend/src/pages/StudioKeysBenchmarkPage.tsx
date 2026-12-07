import React, { useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  ArrowDownTrayIcon,
  BoltIcon,
  CheckBadgeIcon,
  ClipboardDocumentIcon,
  InformationCircleIcon,
  KeyIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import {
  ZeroKnowledgeEncryption,
  runPqcBenchmark,
  type KeyPair,
  type PqcBenchmarkReport,
} from '../crypto';
import { useLanguage } from '../contexts/LanguageContext';

type AnyKeyAlgorithm = 'Kyber1024' | 'X25519' | 'Dilithium3' | 'Dilithium5' | 'Ed25519';

const StudioKeysBenchmarkPage: React.FC = () => {
  const { t } = useLanguage();

  // Key Generator state
  const [keyAlgo, setKeyAlgo] = useState<AnyKeyAlgorithm>('Kyber1024');
  const [generatedKeyPair, setGeneratedKeyPair] = useState<KeyPair | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Detached Sign & Verify state
  const [signAlgo, setSignAlgo] = useState<'Dilithium3' | 'Dilithium5' | 'Ed25519'>('Dilithium3');
  const [signFile, setSignFile] = useState<File | null>(null);
  const [signPrivKey, setSignPrivKey] = useState('');
  const [signPubKey, setSignPubKey] = useState('');
  const [detachedSig, setDetachedSig] = useState('');
  const [verifyStatus, setVerifyStatus] = useState<boolean | null>(null);

  // Benchmark state
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [benchmarkReport, setBenchmarkReport] = useState<PqcBenchmarkReport | null>(null);

  const ALGO_GUIDES: Record<AnyKeyAlgorithm, { role: string; summary: string }> = {
    Kyber1024: {
      role: t('File Encryption Key (Recommended · Post-Quantum)', 'Khóa MÃ HÓA tệp (Khuyên dùng · Kháng lượng tử)'),
      summary: t(
        'NIST FIPS 203 standard. Use in "Encrypt (.zkenc) → Post-Quantum Hybrid" so others can encrypt files only you can open.',
        'Chuẩn NIST FIPS 203. Dùng ở mục "Mã hóa (.zkenc) → Mã hóa Lai PQC" để người khác khóa tệp mà chỉ bạn mở được.'
      ),
    },
    X25519: {
      role: t('File Encryption Key (Classical · Tiny 32 B key)', 'Khóa MÃ HÓA tệp (Cổ điển · Khóa siêu ngắn 32 B)'),
      summary: t(
        'Fast elliptic-curve key exchange. Very compact keys, ideal when post-quantum resistance is not required.',
        'Chuẩn đường cong Elliptic tốc độ cao, khóa rất ngắn, phù hợp khi chưa cần kháng lượng tử.'
      ),
    },
    Dilithium3: {
      role: t('Digital Signature Key (Recommended · Balanced PQC)', 'Khóa KÝ SỐ tệp (Khuyên dùng · Kháng lượng tử cân bằng)'),
      summary: t(
        'NIST FIPS 204 (ML-DSA-65). Best default choice for proving authorship and tamper-proofing documents.',
        'Chuẩn NIST FIPS 204 (ML-DSA-65). Lựa chọn mặc định tốt nhất để ký đóng dấu xác nhận tác giả & chống sửa đổi tệp.'
      ),
    },
    Dilithium5: {
      role: t('Digital Signature Key (Maximum PQC Security)', 'Khóa KÝ SỐ tệp (Kháng lượng tử mức cao nhất)'),
      summary: t(
        'NIST FIPS 204 (ML-DSA-87 / AES-256 equivalent). Larger signature (4,627 B) for long-term archival.',
        'Chuẩn NIST FIPS 204 (ML-DSA-87). Chữ ký lớn hơn (4.627 B), dành cho tài liệu lưu trữ dài hạn tối mật.'
      ),
    },
    Ed25519: {
      role: t('Digital Signature Key (Classical · Shortest 64 B)', 'Khóa KÝ SỐ tệp (Cổ điển · Chữ ký ngắn nhất 64 B)'),
      summary: t(
        'Widely used classical signature scheme (SSH/Git). Extremely compact 64-byte signature.',
        'Chuẩn ký số cổ điển phổ biến (SSH/Git), tốc độ cực nhanh và chữ ký chỉ 64 byte.'
      ),
    },
  };

  const EXPECTED_SIGN_KEY_BYTES: Record<
    'Dilithium3' | 'Dilithium5' | 'Ed25519',
    { priv: number; pub: number }
  > = {
    Dilithium3: { priv: 4032, pub: 1952 },
    Dilithium5: { priv: 4896, pub: 2592 },
    Ed25519: { priv: 32, pub: 32 },
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t(`Copied ${label}!`, `Đã sao chép ${label}!`));
    } catch {
      toast.error(t('Could not copy automatically', 'Không tự sao chép được'));
    }
  };

  const downloadText = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleGenerateKey = async () => {
    setIsGenerating(true);
    try {
      const kp = await ZeroKnowledgeEncryption.generateKeyPair(keyAlgo);
      setGeneratedKeyPair(kp);
      if (keyAlgo === 'Dilithium3' || keyAlgo === 'Dilithium5' || keyAlgo === 'Ed25519') {
        setSignAlgo(keyAlgo);
        setSignPubKey(ZeroKnowledgeEncryption.arrayBufferToBase64(kp.publicKey));
        setSignPrivKey(ZeroKnowledgeEncryption.arrayBufferToBase64(kp.privateKey));
        setDetachedSig('');
        setVerifyStatus(null);
      }
      toast.success(t(`Generated ${keyAlgo} keypair`, `Đã tạo cặp khóa ${keyAlgo}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Key generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleQuickGenerateSignKey = async () => {
    try {
      const kp = await ZeroKnowledgeEncryption.generateKeyPair(signAlgo);
      setSignPrivKey(ZeroKnowledgeEncryption.arrayBufferToBase64(kp.privateKey));
      setSignPubKey(ZeroKnowledgeEncryption.arrayBufferToBase64(kp.publicKey));
      setDetachedSig('');
      setVerifyStatus(null);
      toast.success(
        t(
          `Generated ${signAlgo} signing keypair and filled both fields!`,
          `Đã tạo & điền sẵn cặp khóa ký ${signAlgo}!`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Key generation failed');
    }
  };

  const handleSignFile = async () => {
    if (!signFile || !signPrivKey.trim()) {
      toast.error(t('Select a file and provide a signing private key', 'Chọn tệp và nhập khóa bí mật để ký'));
      return;
    }
    try {
      const priv = ZeroKnowledgeEncryption.base64ToArrayBuffer(signPrivKey.trim());
      const expected = EXPECTED_SIGN_KEY_BYTES[signAlgo].priv;
      if (priv.byteLength !== expected) {
        toast.error(
          t(
            `Wrong key for ${signAlgo}: expected ${expected} B private key, got ${priv.byteLength} B. Click "Generate Signing Key" above.`,
            `Sai loại khóa cho ${signAlgo}: cần khóa bí mật ${expected} byte, nhưng khóa bạn dán dài ${priv.byteLength} byte. Hãy bấm "Tạo khóa ký nhanh" ở trên.`
          )
        );
        return;
      }
      const data = new Uint8Array(await signFile.arrayBuffer());
      const sig = await ZeroKnowledgeEncryption.sign(data, priv, signAlgo);
      setDetachedSig(ZeroKnowledgeEncryption.arrayBufferToBase64(sig));
      setVerifyStatus(null);
      toast.success(
        t(`Signed with ${signAlgo} (${sig.byteLength} bytes)`, `Đã ký bằng ${signAlgo} (${sig.byteLength} byte)`)
      );
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : t('Signing failed — check your Base64 private key', 'Ký thất bại — kiểm tra lại khóa bí mật Base64')
      );
    }
  };

  const handleVerifyFile = async () => {
    if (!signFile || !signPubKey.trim() || !detachedSig.trim()) {
      toast.error(t('Select file, public key, and signature', 'Cần đủ tệp, khóa công khai và chữ ký'));
      return;
    }
    try {
      const pub = ZeroKnowledgeEncryption.base64ToArrayBuffer(signPubKey.trim());
      const expectedPub = EXPECTED_SIGN_KEY_BYTES[signAlgo].pub;
      if (pub.byteLength !== expectedPub) {
        setVerifyStatus(false);
        toast.error(
          t(
            `Wrong public key for ${signAlgo}: expected ${expectedPub} B, got ${pub.byteLength} B.`,
            `Sai khóa công khai cho ${signAlgo}: cần ${expectedPub} byte, nhưng khóa bạn dán dài ${pub.byteLength} byte.`
          )
        );
        return;
      }
      const data = new Uint8Array(await signFile.arrayBuffer());
      const sig = ZeroKnowledgeEncryption.base64ToArrayBuffer(detachedSig.trim());
      const ok = await ZeroKnowledgeEncryption.verify(data, sig, pub, signAlgo);
      setVerifyStatus(ok);
      if (ok) {
        toast.success(t('Signature is VALID', 'Chữ ký HỢP LỆ'));
      } else {
        toast.error(t('Signature is INVALID', 'Chữ ký KHÔNG HỢP LỆ'));
      }
    } catch (err) {
      setVerifyStatus(false);
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : t('Verification failed — invalid Base64 key or signature', 'Xác minh thất bại — khóa hoặc chữ ký không hợp lệ')
      );
    }
  };

  const handleRunBenchmark = async () => {
    setIsBenchmarking(true);
    try {
      const report = await runPqcBenchmark(512 * 1024);
      setBenchmarkReport(report);
      toast.success(t('Live PQC benchmark completed', 'Hoàn tất đo hiệu năng PQC trực tiếp'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Benchmark failed');
    } finally {
      setIsBenchmarking(false);
    }
  };

  const activeGuide = ALGO_GUIDES[keyAlgo];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-secondary-900 dark:text-white">
          {t('Keys, Detached Signatures & Live PQC Benchmark', 'Quản lý Khóa, Chữ ký số & Đo hiệu năng PQC')}
        </h1>
        <p className="text-sm text-secondary-600 dark:text-secondary-400">
          {t(
            'Note: Encryption keys (2 types: ML-KEM-1024, X25519) lock files; Signing keys (3 types: ML-DSA-65, ML-DSA-87, Ed25519) prove file authorship. They are separate cryptographic primitives.',
            'Lưu ý dễ hiểu: Khóa MÃ HÓA (2 loại: ML-KEM-1024, X25519) dùng để khóa/mở tệp; Khóa KÝ SỐ (3 loại: ML-DSA-65, ML-DSA-87, Ed25519) dùng để đóng dấu & kiểm tra tác giả — 2 nhóm này không dùng lẫn cho nhau.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Key Generator (5 cols) */}
        <section className="xl:col-span-5 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <KeyIcon className="h-5 w-5 text-primary-600" />
            <h2 className="font-semibold text-base">{t('1. Keypair Generator', '1. Tạo cặp khóa')}</h2>
          </div>

          <div className="flex gap-2">
            <select
              data-testid="keygen-algo-select"
              value={keyAlgo}
              onChange={(e) => setKeyAlgo(e.target.value as AnyKeyAlgorithm)}
              className="flex-1 min-w-0 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-xs sm:text-sm"
            >
              <optgroup label={t('🔒 File Encryption Keys (2 algorithms)', '🔒 Khóa MÃ HÓA tệp (2 chuẩn)')}>
                <option value="Kyber1024">
                  {t('ML-KEM-1024 (Recommended · Post-Quantum)', 'ML-KEM-1024 / Kyber1024 (Khuyên dùng · Kháng lượng tử)')}
                </option>
                <option value="X25519">
                  {t('X25519 (Classical · Compact 32 B)', 'X25519 (Cổ điển · Nhẹ, khóa ngắn 32 B)')}
                </option>
              </optgroup>
              <optgroup label={t('✍️ Digital Signature Keys (3 algorithms)', '✍️ Khóa KÝ SỐ tệp (3 chuẩn)')}>
                <option value="Dilithium3">
                  {t('ML-DSA-65 / Dilithium3 (Recommended · Balanced PQC)', 'ML-DSA-65 / Dilithium3 (Khuyên dùng · Cân bằng)')}
                </option>
                <option value="Dilithium5">
                  {t('ML-DSA-87 / Dilithium5 (Max Security PQC)', 'ML-DSA-87 / Dilithium5 (Mức bảo mật cao nhất)')}
                </option>
                <option value="Ed25519">
                  {t('Ed25519 (Classical · Shortest 64 B)', 'Ed25519 (Cổ điển · Chữ ký ngắn nhất 64 B)')}
                </option>
              </optgroup>
            </select>
            <button
              type="button"
              data-testid="keygen-btn"
              disabled={isGenerating}
              onClick={handleGenerateKey}
              className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold shrink-0"
            >
              {isGenerating ? '...' : t('Generate', 'Tạo khóa')}
            </button>
          </div>

          {/* Clear human explanation for currently selected algorithm */}
          <div className="p-3 rounded-xl bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800 text-xs space-y-1">
            <div className="font-semibold text-primary-700 dark:text-primary-400 flex items-center gap-1.5">
              <InformationCircleIcon className="h-4 w-4 shrink-0" />
              <span>{activeGuide.role}</span>
            </div>
            <p className="text-secondary-600 dark:text-secondary-400 leading-relaxed">
              {activeGuide.summary}
            </p>
          </div>

          {generatedKeyPair ? (
            <div data-testid="keygen-result" className="space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {t('Public Key (Safe to share)', 'Khóa công khai (Gửi cho người khác)')} · {generatedKeyPair.publicKey.byteLength} B
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.publicKey),
                          t('Public Key', 'Khóa công khai')
                        )
                      }
                      className="inline-flex items-center gap-1 text-secondary-600 dark:text-secondary-300 hover:text-primary-600"
                    >
                      <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                      {t('Copy', 'Chép')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadText(
                          ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.publicKey),
                          `${generatedKeyPair.algorithm}_public.key`
                        )
                      }
                      className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 hover:underline font-medium"
                    >
                      <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                      {t('Save .key', 'Tải về')}
                    </button>
                  </div>
                </div>
                <textarea
                  readOnly
                  rows={3}
                  value={ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.publicKey)}
                  className="w-full rounded-lg border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-950 p-2 font-mono text-[11px]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    {t('Private Key (Keep Secret!)', 'Khóa bí mật (Giữ kín tuyệt đối!)')} · {generatedKeyPair.privateKey.byteLength} B
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.privateKey),
                          t('Private Key', 'Khóa bí mật')
                        )
                      }
                      className="inline-flex items-center gap-1 text-secondary-600 dark:text-secondary-300 hover:text-amber-600"
                    >
                      <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                      {t('Copy', 'Chép')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadText(
                          ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.privateKey),
                          `${generatedKeyPair.algorithm}_private.key`
                        )
                      }
                      className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline font-medium"
                    >
                      <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                      {t('Save .key', 'Tải về')}
                    </button>
                  </div>
                </div>
                <textarea
                  readOnly
                  rows={3}
                  value={ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.privateKey)}
                  className="w-full rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/40 dark:bg-secondary-950 p-2 font-mono text-[11px]"
                />
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-secondary-500 border border-dashed border-secondary-200 dark:border-secondary-800 rounded-xl">
              {t(
                'Click "Generate" above to create a real keypair locally in your browser.',
                'Bấm "Tạo khóa" ở trên để sinh cặp khóa thật ngay trên trình duyệt.'
              )}
            </div>
          )}
        </section>

        {/* Right: Detached File Sign & Verify (7 cols) */}
        <section className="xl:col-span-7 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-base">
              {t('2. Detached File Sign & Verify', '2. Ký số & Xác minh tệp tách biệt')}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={signAlgo}
                onChange={(e) => {
                  setSignAlgo(e.target.value as 'Dilithium3' | 'Dilithium5' | 'Ed25519');
                  setVerifyStatus(null);
                }}
                className="rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="Dilithium3">ML-DSA-65 / Dilithium3 ({t('Recommended', 'Khuyên dùng')})</option>
                <option value="Dilithium5">ML-DSA-87 / Dilithium5 ({t('Max PQC', 'PQC Tối đa')})</option>
                <option value="Ed25519">Ed25519 ({t('Classical 64 B', 'Cổ điển 64 B')})</option>
              </select>
              <button
                type="button"
                data-testid="quick-sign-keygen-btn"
                onClick={handleQuickGenerateSignKey}
                className="px-3 py-1.5 rounded-lg bg-primary-50 dark:bg-primary-950/60 border border-primary-200 dark:border-primary-800 text-primary-700 dark:text-primary-300 text-xs font-semibold hover:bg-primary-100 dark:hover:bg-primary-900/50"
              >
                {t('Generate Signing Key', 'Tạo khóa ký nhanh')}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-secondary-700 dark:text-secondary-300">
              {t('File to Sign or Verify', 'Chọn tệp cần Ký hoặc Xác minh')}
            </label>
            <input
              type="file"
              data-testid="sign-file-input"
              onChange={(e) => {
                setSignFile(e.target.files?.[0] || null);
                setVerifyStatus(null);
              }}
              className="block w-full text-xs text-secondary-600 dark:text-secondary-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-secondary-100 dark:file:bg-secondary-800 file:font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-amber-700 dark:text-amber-400">
                  {t('Private Key (Used ONLY to Sign)', 'Khóa bí mật (CHỈ dùng khi bấm Ký tệp)')}
                </label>
                {signPrivKey && (
                  <button
                    type="button"
                    onClick={() => downloadText(signPrivKey, `${signAlgo}_sign_private.key`)}
                    className="text-[11px] text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    <ArrowDownTrayIcon className="h-3 w-3" />
                    {t('Save', 'Tải')}
                  </button>
                )}
              </div>
              <textarea
                rows={3}
                value={signPrivKey}
                onChange={(e) => setSignPrivKey(e.target.value)}
                placeholder={t('Paste Base64 signing private key...', 'Dán khóa bí mật ký số (Base64)...')}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-2 text-[11px] font-mono"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {t('Public Key (Used to Verify)', 'Khóa công khai (Dùng khi bấm Xác minh)')}
                </label>
                {signPubKey && (
                  <button
                    type="button"
                    onClick={() => downloadText(signPubKey, `${signAlgo}_sign_public.key`)}
                    className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    <ArrowDownTrayIcon className="h-3 w-3" />
                    {t('Save', 'Tải')}
                  </button>
                )}
              </div>
              <textarea
                rows={3}
                value={signPubKey}
                onChange={(e) => {
                  setSignPubKey(e.target.value);
                  setVerifyStatus(null);
                }}
                placeholder={t('Paste Base64 public key to verify...', 'Dán khóa công khai (Base64) để xác minh...')}
                className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-2 text-[11px] font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-secondary-700 dark:text-secondary-300">
                {t('Detached Signature (.sig Base64)', 'Chữ ký số tách biệt (.sig dạng Base64)')}
              </label>
              {detachedSig && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => copyText(detachedSig, t('signature', 'chữ ký số'))}
                    className="inline-flex items-center gap-1 text-secondary-600 dark:text-secondary-300 hover:text-primary-600"
                  >
                    <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                    {t('Copy', 'Sao chép')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadText(
                        detachedSig,
                        `${signFile?.name || 'document'}.${signAlgo.toLowerCase()}.sig`
                      )
                    }
                    className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 hover:underline font-medium"
                  >
                    <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                    {t('Download .sig', 'Tải file .sig')}
                  </button>
                </div>
              )}
            </div>
            <textarea
              rows={3}
              value={detachedSig}
              onChange={(e) => {
                setDetachedSig(e.target.value);
                setVerifyStatus(null);
              }}
              placeholder={t(
                'Signature will appear here after clicking "Sign File", or paste a received .sig to verify',
                'Chữ ký sẽ hiện ở đây sau khi bấm "Ký tệp", hoặc dán chữ ký nhận được vào đây để xác minh'
              )}
              className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-2 text-[11px] font-mono"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleSignFile}
              className="flex-1 py-2.5 px-4 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              {t('Sign File', 'Ký tệp')}
            </button>
            <button
              type="button"
              onClick={handleVerifyFile}
              className="flex-1 py-2.5 px-4 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-xs sm:text-sm font-semibold transition-colors"
            >
              {t('Verify Signature', 'Xác minh chữ ký')}
            </button>
          </div>

          {verifyStatus !== null && (
            <div
              data-testid="verify-result-banner"
              className={`p-3 rounded-lg text-xs font-semibold flex items-center gap-2 ${
                verifyStatus
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
              }`}
            >
              {verifyStatus ? (
                <CheckBadgeIcon className="h-4 w-4 shrink-0" />
              ) : (
                <XCircleIcon className="h-4 w-4 shrink-0" />
              )}
              <span>
                {verifyStatus
                  ? t('Detached signature verified successfully.', 'Chữ ký tách biệt hợp lệ.')
                  : t(
                      'Signature verification failed! File, Public Key, or Signature was modified.',
                      'Xác minh chữ ký thất bại! Tệp gốc, Khóa công khai hoặc Chữ ký không khớp.'
                    )}
              </span>
            </div>
          )}
        </section>
      </div>

      {/* Live Classical vs Post-Quantum Benchmark */}
      <section className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-base flex items-center gap-2">
              <BoltIcon className="h-5 w-5 text-amber-500" />
              {t('3. Live Browser Benchmark: Classical vs Post-Quantum', '3. Đo hiệu năng trực tiếp: Cổ điển vs Kháng lượng tử')}
            </h2>
            <p className="text-xs text-secondary-500 mt-0.5">
              {t(
                'Measures real keygen, encapsulate/wrap, sign, verify timings and wire sizes directly on your CPU.',
                'Đo trực tiếp thời gian sinh khóa, bọc khóa, ký, xác minh và kích thước khóa/chữ ký ngay trên CPU máy bạn.'
              )}
            </p>
          </div>
          <button
            type="button"
            data-testid="run-benchmark-btn"
            disabled={isBenchmarking}
            onClick={handleRunBenchmark}
            className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-semibold shrink-0"
          >
            {isBenchmarking
              ? t('Running Benchmark...', 'Đang đo hiệu năng...')
              : t('Run Live Benchmark', 'Chạy đo hiệu năng')}
          </button>
        </div>

        {benchmarkReport && (
          <div data-testid="benchmark-results" className="space-y-4 overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-secondary-200 dark:border-secondary-800 text-secondary-500">
                  <th className="py-2 pr-3">{t('Primitive', 'Thuật toán')}</th>
                  <th className="py-2 pr-3">{t('Standard', 'Chuẩn')}</th>
                  <th className="py-2 pr-3">Keygen</th>
                  <th className="py-2 pr-3">Wrap / Sign</th>
                  <th className="py-2 pr-3">Unwrap / Verify</th>
                  <th className="py-2 pr-3">PubKey</th>
                  <th className="py-2">Cipher / Sig</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100 dark:divide-secondary-800">
                {benchmarkReport.kem.map((row) => (
                  <tr key={row.algorithm}>
                    <td className="py-2 pr-3 font-semibold">{row.algorithm}</td>
                    <td className="py-2 pr-3">{row.standard}</td>
                    <td className="py-2 pr-3 font-mono">{row.keygenMs} ms</td>
                    <td className="py-2 pr-3 font-mono">{row.wrapMs} ms</td>
                    <td className="py-2 pr-3 font-mono">{row.unwrapMs} ms</td>
                    <td className="py-2 pr-3 font-mono">{row.publicKeyBytes} B</td>
                    <td className="py-2 font-mono">{row.wrappedKeyBytes} B</td>
                  </tr>
                ))}
                {benchmarkReport.signatures.map((row) => (
                  <tr key={row.algorithm}>
                    <td className="py-2 pr-3 font-semibold">{row.algorithm}</td>
                    <td className="py-2 pr-3">{row.standard}</td>
                    <td className="py-2 pr-3 font-mono">{row.keygenMs} ms</td>
                    <td className="py-2 pr-3 font-mono">{row.signMs} ms</td>
                    <td className="py-2 pr-3 font-mono">{row.verifyMs} ms</td>
                    <td className="py-2 pr-3 font-mono">{row.publicKeyBytes} B</td>
                    <td className="py-2 font-mono">{row.signatureBytes} B</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {benchmarkReport.symmetric.map((s) => (
                <div
                  key={s.algorithm}
                  className="p-3 rounded-lg bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800 text-xs"
                >
                  <div className="font-semibold">{s.algorithm} (512 KB AEAD)</div>
                  <div className="text-secondary-600 dark:text-secondary-400 mt-1 font-mono">
                    Encrypt: {s.encryptMs} ms ({s.encryptThroughputMBs} MB/s) · Decrypt: {s.decryptMs} ms ({s.decryptThroughputMBs} MB/s)
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export default StudioKeysBenchmarkPage;
