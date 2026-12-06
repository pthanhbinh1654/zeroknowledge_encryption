import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  ArrowLeftIcon,
  ChartBarIcon,
  Cog6ToothIcon,
  FolderIcon,
  UserIcon,
} from '@heroicons/react/24/outline';
import clsx from 'clsx';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';

const AccountSubNav: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();

  const items = [
    { to: '/vault', label: t('Vault Files', 'Kho tệp Vault'), icon: FolderIcon },
    { to: '/dashboard', label: t('Overview', 'Tổng quan'), icon: ChartBarIcon },
    { to: '/profile', label: t('Profile', 'Hồ sơ'), icon: UserIcon },
    { to: '/settings', label: t('Settings & Security', 'Cài đặt & Bảo mật'), icon: Cog6ToothIcon },
  ];

  return (
    <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
      <div className="flex items-center gap-2 min-w-0">
        <div className="h-7 w-7 rounded-full bg-primary-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
          {(user?.username || user?.email || 'U').charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold text-secondary-900 dark:text-white truncate">
            {user?.username || user?.email}
          </div>
          <div className="text-[11px] text-secondary-500 dark:text-secondary-400 truncate">
            {t('Self-Hosted Vault Account', 'Tài khoản Kho Vault')}
          </div>
        </div>
      </div>

      <nav
        aria-label="Account sections"
        className="flex flex-wrap items-center gap-1 rounded-lg bg-secondary-100 dark:bg-secondary-800 p-1"
      >
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              clsx(
                'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap',
                isActive
                  ? 'bg-white dark:bg-secondary-900 text-primary-600 dark:text-primary-400 shadow-sm'
                  : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900 dark:hover:text-white'
              )
            }
          >
            <item.icon className="h-3.5 w-3.5" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <Link
        to="/"
        className="hidden xl:inline-flex items-center gap-1 text-xs font-medium text-secondary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        <span>{t('Send Secret', 'Gửi Mật')}</span>
      </Link>
    </div>
  );
};

export default AccountSubNav;
