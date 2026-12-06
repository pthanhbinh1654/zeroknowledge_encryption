import React from 'react';
import { Link } from 'react-router-dom';
import {
  Cog6ToothIcon,
  FolderIcon,
  ServerStackIcon,
  ShieldCheckIcon,
  UserIcon,
} from '@heroicons/react/24/outline';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import FilesPage from './FilesPage';

const VaultPortalPage: React.FC = () => {
  const { isAuthenticated, user } = useAuth();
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
              'You do NOT need an account to encrypt, decrypt, inspect, or sign files locally in this studio. Sign in only if you are running the FastAPI Self-Hosted Vault backend to store encrypted blobs across devices.',
              'Bạn KHÔNG cần tài khoản để mã hóa, giải mã, kiểm tra hay ký số tệp cục bộ trên trình duyệt. Chỉ cần đăng nhập khi bạn tự vận hành backend FastAPI Vault để lưu trữ bản mã đa thiết bị.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            to="/login"
            className="px-5 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold"
          >
            {t('Sign In to Vault', 'Đăng nhập Vault')}
          </Link>
          <Link
            to="/register"
            className="px-5 py-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-sm font-semibold"
          >
            {t('Create Vault Account', 'Tạo tài khoản Vault')}
          </Link>
        </div>

        <div className="pt-4 border-t border-secondary-100 dark:border-secondary-800 text-xs text-secondary-500 flex items-center justify-center gap-2">
          <ShieldCheckIcon className="h-4 w-4 text-emerald-500" />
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 px-4 py-3">
        <div className="flex items-center gap-2 text-sm">
          <FolderIcon className="h-5 w-5 text-primary-600" />
          <span className="font-semibold">
            {t(`Encrypted Vault — ${user?.email || user?.username}`, `Kho mã hóa — ${user?.email || user?.username}`)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800"
          >
            Dashboard
          </Link>
          <Link
            to="/profile"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800"
          >
            <UserIcon className="h-3.5 w-3.5" />
            {t('Profile', 'Hồ sơ')}
          </Link>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800"
          >
            <Cog6ToothIcon className="h-3.5 w-3.5" />
            {t('Security & 2FA', 'Bảo mật & 2FA')}
          </Link>
        </div>
      </div>

      <FilesPage />
    </div>
  );
};

export default VaultPortalPage;
