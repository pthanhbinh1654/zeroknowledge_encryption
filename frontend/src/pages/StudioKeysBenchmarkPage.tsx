import React, { useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  ArrowDownTrayIcon,
  BoltIcon,
  CheckBadgeIcon,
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

  const handleGenerateKey = async () => {
    setIsGenerating(true);
    try {
      const kp = await ZeroKnowledgeEncryption.generateKeyPair(keyAlgo);
      setGeneratedKeyPair(kp);
      if (keyAlgo === 'Dilithium3' || keyAlgo === 'Dilithium5' || keyAlgo === 'Ed25519') {
        setSignAlgo(keyAlgo);
        setSignPubKey(ZeroKnowledgeEncryption.arrayBufferToBase64(kp.publicKey));
        setSignPrivKey(ZeroKnowledgeEncryption.arrayBufferToBase64(kp.privateKey));
      }
      toast.success(t(`Generated ${keyAlgo} keypair`, `Đã tạo cặp khóa ${keyAlgo}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Key generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const EXPECTED_SIGN_KEY_BYTES: Record<
    'Dilithium3' | 'Dilithium5' | 'Ed25519',
    { priv: number; pub: number }
  > = {
    Dilithium3: { priv: 4032, pub: 1952 },
    Dilithium5: { priv: 4896, pub: 2592 },
    Ed25519: { priv: 32, pub: 32 },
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
          `Generated ${signAlgo} signing keypair and filled fields!`,
          `Đã tạo & điền sẵn cặp khóa ký ${signAlgo}!`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Key generation failed');
    }
  };

  const handleSignFile = async () => {
    if (!signFile || !signPrivKey.trim()) {
      toast.error(t('Select a file and provide a signing private key', 'Chọn tệp và nhập khóa bí mật ký số'));
      return;
    }
    try {
      const priv = ZeroKnowledgeEncryption.base64ToArrayBuffer(signPrivKey.trim());
      const expected = EXPECTED_SIGN_KEY_BYTES[signAlgo].priv;
      if (priv.byteLength !== expected) {
        toast.error(
          t(
            `Wrong key for ${signAlgo}: expected ${expected} B private key, got ${priv.byteLength} B. (Did you paste a Kyber/X25519 encryption key? Click "Generate Signing Key" above.)`,
            `Sai loại khóa cho ${signAlgo}: cần khóa bí mật ${expected} byte, nhưng khóa bạn dán dài ${priv.byteLength} byte. (Có thể bạn dán nhầm khóa mã hóa Kyber/X25519 — hãy bấm nút "Tạo khóa ký nhanh" ở trên.)`
          )
        );
        return;
      }
      const data = new Uint8Array(await signFile.arrayBuffer());
      const sig = await ZeroKnowledgeEncryption.sign(data, priv, signAlgo);
      setDetachedSig(ZeroKnowledgeEncryption.arrayBufferToBase64(sig));
      setVerifyStatus(null);
      toast.success(t(`Signed with ${signAlgo} (${sig.byteLength} bytes)`, `Đã ký bằng ${signAlgo} (${sig.byteLength} byte)`));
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
      const report = await runPqcBenchmark(512 * 1024); // 512 KB payload for snappy live UI
      setBenchmarkReport(report);
      toast.success(t('Live PQC benchmark completed', 'Hoàn tất đo hiệu năng PQC trực tiếp'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Benchmark failed');
    } finally {
      setIsBenchmarking(false);
    }
  };

  const downloadText = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain' });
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
          {t('Keys, Detached Signatures & Live PQC Benchmark', 'Quản lý Khóa, Chữ ký số & Đo hiệu năng PQC')}
        </h1>
        <p className="text-sm text-secondary-600 dark:text-secondary-400 mt-1">
          {t(
            'Generate NIST FIPS 203/204 & classical keys, sign/verify detached file signatures, and benchmark Post-Quantum performance directly on your CPU.',
            'Sinh cặp khóa NIST FIPS 203/204 & cổ điển, ký/xác minh chữ ký tách biệt và đo hiệu năng kháng lượng tử ngay trên CPU máy bạn.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Key Generator */}
        <section className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <KeyIcon className="h-5 w-5 text-primary-600" />
            <h2 className="font-semibold text-base">{t('Keypair Generator', 'Tạo cặp khóa')}</h2>
          </div>

          <div className="flex gap-2">
            <select
              data-testid="keygen-algo-select"
              value={keyAlgo}
              onChange={(e) => setKeyAlgo(e.target.value as AnyKeyAlgorithm)}
              className="flex-1 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
            >
              <option value="Kyber1024">ML-KEM-1024 / Kyber1024 (Encryption — PQC)</option>
              <option value="X25519">X25519 (Encryption — Classical)</option>
              <option value="Dilithium3">ML-DSA-65 / Dilithium3 (Signature — PQC)</option>
              <option value="Dilithium5">ML-DSA-87 / Dilithium5 (Signature — PQC)</option>
              <option value="Ed25519">Ed25519 (Signature — Classical)</option>
            </select>
            <button
              type="button"
              data-testid="keygen-btn"
              disabled={isGenerating}
              onClick={handleGenerateKey}
              className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold"
            >
              {isGenerating ? '...' : t('Generate', 'Tạo khóa')}
            </button>
          </div>

          {generatedKeyPair && (
            <div data-testid="keygen-result" className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold">
                    {t('Public Key', 'Khóa công khai')} ({generatedKeyPair.publicKey.byteLength} B)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadText(
                        ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.publicKey),
                        `${generatedKeyPair.algorithm}_public.key`
                      )
                    }
                    className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 hover:underline"
                  >
                    <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                    {t('Download', 'Tải về')}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={2}
                  value={ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.publicKey)}
                  className="w-full rounded border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-950 p-2 font-mono text-[11px]"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    {t('Private Key (Keep Secret)', 'Khóa bí mật (Bảo mật tuyệt đối)')} ({generatedKeyPair.privateKey.byteLength} B)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadText(
                        ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.privateKey),
                        `${generatedKeyPair.algorithm}_private.key`
                      )
                    }
                    className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                    {t('Download', 'Tải về')}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={2}
                  value={ZeroKnowledgeEncryption.arrayBufferToBase64(generatedKeyPair.privateKey)}
                  className="w-full rounded border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-950 p-2 font-mono text-[11px]"
                />
              </div>
            </div>
          )}
        </section>

        {/* Detached Sign & Verify */}
        <section className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-base">
              {t('Detached File Sign & Verify', 'Ký số & Xác minh tệp tách biệt')}
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={signAlgo}
                onChange={(e) => setSignAlgo(e.target.value as 'Dilithium3' | 'Dilithium5' | 'Ed25519')}
                className="rounded-md border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-2 py-1 text-xs"
              >
                <option value="Dilithium3">ML-DSA-65 (Dilithium3)</option>
                <option value="Dilithium5">ML-DSA-87 (Dilithium5)</option>
                <option value="Ed25519">Ed25519</option>
              </select>
              <button
                type="button"
                data-testid="quick-sign-keygen-btn"
                onClick={handleQuickGenerateSignKey}
                className="px-2.5 py-1 rounded-md bg-primary-50 dark:bg-primary-950/60 border border-primary-200 dark:border-primary-800 text-primary-700 dark:text-primary-300 text-xs font-semibold hover:bg-primary-100 dark:hover:bg-primary-900/50"
              >
                {t('Generate Signing Key', 'Tạo khóa ký nhanh')}
              </button>
            </div>
          </div>

          <input
            type="file"
            data-testid="sign-file-input"
            onChange={(e) => setSignFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-secondary-600 dark:text-secondary-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-secondary-100 dark:file:bg-secondary-800 file:font-semibold"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <textarea
              rows={2}
              value={signPrivKey}
              onChange={(e) => setSignPrivKey(e.target.value)}
              placeholder={t('Private Key (Base64) to sign', 'Khóa bí mật (Base64) để ký')}
              className="rounded border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-2 text-[11px] font-mono"
            />
            <textarea
              rows={2}
              value={signPubKey}
              onChange={(e) => setSignPubKey(e.target.value)}
              placeholder={t('Public Key (Base64) to verify', 'Khóa công khai (Base64) để xác minh')}
              className="rounded border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-2 text-[11px] font-mono"
            />
          </div>

          <textarea
            rows={2}
            value={detachedSig}
            onChange={(e) => setDetachedSig(e.target.value)}
            placeholder={t('Detached signature (Base64)', 'Chữ ký số tách biệt (Base64)')}
            className="w-full rounded border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 p-2 text-[11px] font-mono"
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSignFile}
              className="flex-1 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold"
            >
              {t('Sign File', 'Ký tệp')}
            </button>
            <button
              type="button"
              onClick={handleVerifyFile}
              className="flex-1 py-2 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-xs font-semibold"
            >
              {t('Verify Signature', 'Xác minh chữ ký')}
            </button>
          </div>

          {verifyStatus !== null && (
            <div
              className={`p-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                verifyStatus
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
              }`}
            >
              {verifyStatus ? (
                <CheckBadgeIcon className="h-4 w-4" />
              ) : (
                <XCircleIcon className="h-4 w-4" />
              )}
              {verifyStatus
                ? t('Detached signature verified successfully.', 'Chữ ký tách biệt hợp lệ.')
                : t('Signature verification failed!', 'Xác minh chữ ký thất bại!')}
            </div>
          )}
        </section>
      </div>

      {/* Live Classical vs Post-Quantum Benchmark */}
      <section className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-base flex items-center gap-2">
              <BoltIcon className="h-5 w-5 text-amber-500" />
              {t('Live Browser Benchmark: Classical vs Post-Quantum', 'Đo hiệu năng trực tiếp: Cổ điển vs Kháng lượng tử')}
            </h2>
            <p className="text-xs text-secondary-500 mt-0.5">
              {t(
                'Measures real keygen, encapsulate/wrap, sign, verify timings and key/signature wire sizes on your device.',
                'Đo trực tiếp thời gian sinh khóa, bọc khóa, ký, xác minh và kích thước khóa/chữ ký ngay trên thiết bị của bạn.'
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
