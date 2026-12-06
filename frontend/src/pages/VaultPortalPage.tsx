import React from 'react';
import { Link } from 'react-router-dom';
import { ServerStackIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import AccountSubNav from '../components/Studio/AccountSubNav';
import FilesPage from './FilesPage';

const VaultPortalPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { t } = useLanguage();

  if (!isAuthenticated) {
    return (
      <div className="max-w-2xl mx-auto rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-8 text-center shadow-sm space-y-5">
        <div className="h-14 w-14 mx-auto rounded-2xl bg-primary-100 dark:bg-primary-950 text-primary-600 dark:text-primary-400 flex items-center justify-center">
          <ServerStackIcon className="h-8 w-8" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">
            {t('Optional Self-Hosted Encrypted Vault', 'Kho lưu trữ mã hóa Tự vận hành (Tùy chọn)')}
          </h1>
          <p className="text-sm text-secondary-600 dark:text-secondary-400">
            {t(
              'You do NOT need an account to send secrets, request files, or create offline .locked.html vaults. Sign in only if you want persistent encrypted file storage across devices.',
              'Bạn KHÔNG cần tài khoản để gửi mật, nhận tệp kín hay tạo file .locked.html offline. Chỉ cần đăng nhập nếu muốn lưu trữ bản mã lâu dài trên server tự vận hành.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            to="/login"
            className="px-5 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold transition-colors"
          >
            {t('Sign In to Vault', 'Đăng nhập Vault')}
          </Link>
          <Link
            to="/register"
            className="px-5 py-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-sm font-semibold transition-colors"
          >
            {t('Create Vault Account', 'Tạo tài khoản Vault')}
          </Link>
        </div>

        <div className="pt-4 border-t border-secondary-100 dark:border-secondary-800 text-xs text-secondary-500 flex items-center justify-center gap-2">
          <ShieldCheckIcon className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>
            {t(
              'Server receives ciphertext + metadata only — never plaintext, passwords, or private keys.',
              'Server chỉ nhận bản mã + metadata — không bao giờ thấy dữ liệu gốc, mật khẩu hay khóa bí mật.'
            )}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <AccountSubNav />
      <FilesPage />
    </div>
  );
};

export default VaultPortalPage;
