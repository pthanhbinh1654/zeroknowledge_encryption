import React, { useState } from 'react';
import clsx from 'clsx';
import StudioEncryptPage from './StudioEncryptPage';
import StudioDecryptPage from './StudioDecryptPage';
import StudioKeysBenchmarkPage from './StudioKeysBenchmarkPage';
import VaultPortalPage from './VaultPortalPage';
import { useLanguage } from '../contexts/LanguageContext';

type LabTab = 'encrypt' | 'decrypt' | 'keys' | 'vault';

interface CryptoLabPageProps {
  initialTab?: LabTab;
}

const CryptoLabPage: React.FC<CryptoLabPageProps> = ({ initialTab = 'encrypt' }) => {
  const { t } = useLanguage();
  const [tab, setTab] = useState<LabTab>(initialTab);

  const tabs: Array<{ id: LabTab; label: string }> = [
    { id: 'encrypt', label: t('Encrypt (.zkenc v1)', 'Mã hóa (.zkenc v1)') },
    { id: 'decrypt', label: t('Decrypt & Inspect', 'Giải mã & Inspect') },
    { id: 'keys', label: t('Keys, Sign & PQC Benchmark', 'Khóa, Ký số & Đo PQC') },
    { id: 'vault', label: t('Account Vault', 'Kho tài khoản') },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary-200 dark:border-secondary-800 pb-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-primary-600 dark:text-primary-400">
            {t('Developer & Cryptographer Power Tools', 'Công cụ Chuyên sâu cho Lập trình viên & Bảo mật')}
          </div>
          <p className="text-xs text-secondary-500 mt-0.5">
            {t(
              'Direct control over ciphers, KDFs, NIST FIPS 203/204 keys, .zkenc binary headers, and live CPU benchmarks.',
              'Tùy chỉnh sâu thuật toán, KDF, khóa NIST FIPS 203/204, header nhị phân .zkenc và đo hiệu năng trực tiếp.'
            )}
          </p>
        </div>
        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-secondary-100 dark:bg-secondary-800 p-1">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={clsx(
                'px-3 py-1.5 rounded-md text-xs font-semibold transition-colors',
                tab === item.id
                  ? 'bg-white dark:bg-secondary-900 text-primary-600 dark:text-primary-400 shadow-sm'
                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900 dark:hover:text-white'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'encrypt' && <StudioEncryptPage />}
      {tab === 'decrypt' && <StudioDecryptPage />}
      {tab === 'keys' && <StudioKeysBenchmarkPage />}
      {tab === 'vault' && <VaultPortalPage />}
    </div>
  );
};

export default CryptoLabPage;
