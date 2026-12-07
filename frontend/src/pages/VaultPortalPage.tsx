import React from 'react';
import { Link } from 'react-router-dom';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import FilesPage from './FilesPage';

const VaultPortalPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { t } = useLanguage();

  if (!isAuthenticated) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-8 text-center shadow-sm space-y-5">
        <div className="h-12 w-12 mx-auto rounded-xl bg-primary-100 dark:bg-primary-950 text-primary-600 dark:text-primary-400 flex items-center justify-center">
          <ServerStackIcon className="h-7 w-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold">
            {t('Encrypted Vault', 'Kho tệp Vault')}
          </h1>
          <p className="text-xs sm:text-sm text-secondary-500 dark:text-secondary-400">
            {t(
              'Optional cloud storage for encrypted files. Only ciphertext is stored.',
              'Lưu trữ bản mã lâu dài trên server tự vận hành. Không cần tài khoản cho các công cụ khác.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Link
            to="/login"
            className="px-5 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold transition-colors"
          >
            {t('Sign In', 'Đăng nhập')}
          </Link>
          <Link
            to="/register"
            className="px-5 py-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-sm font-semibold transition-colors"
          >
            {t('Create Account', 'Tạo tài khoản')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <FilesPage />
    </div>
  );
};

export default VaultPortalPage;
