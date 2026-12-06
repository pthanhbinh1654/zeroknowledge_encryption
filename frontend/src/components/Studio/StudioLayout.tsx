import React from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import {
  PaperAirplaneIcon,
  InboxArrowDownIcon,
  LockClosedIcon,
  BeakerIcon,
  ShieldCheckIcon,
  ArrowRightOnRectangleIcon,
} from '@heroicons/react/24/outline';
import clsx from 'clsx';
import ThemeToggle from '../ThemeToggle';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';

const StudioLayout: React.FC = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const { lang, toggleLang, t } = useLanguage();

  const navItems = [
    { to: '/', end: true, label: t('Send Secret', 'Gửi Mật'), icon: PaperAirplaneIcon },
    { to: '/request', end: false, label: t('Request Files', 'Nhận Tệp Kín'), icon: InboxArrowDownIcon },
    { to: '/offline', end: false, label: t('Offline File (.html)', 'Tệp Offline (.html)'), icon: LockClosedIcon },
    { to: '/lab', end: false, label: t('Crypto Lab', 'Phòng Lab'), icon: BeakerIcon },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-secondary-50 dark:bg-secondary-950 text-secondary-900 dark:text-secondary-100 transition-colors">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-secondary-200 dark:border-secondary-800 bg-white/90 dark:bg-secondary-900/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-primary-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheckIcon className="h-5 w-5" />
            </div>
            <div className="leading-tight truncate">
              <div className="font-bold text-base tracking-tight text-secondary-900 dark:text-white">
                ZK-PQC Handoff
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                {t(
                  'Zero-Knowledge Secure Handoff · Browser Encrypted',
                  'Giao Nhận Mật Zero-Knowledge · Mã Hóa 100% Trình Duyệt'
                )}
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                <Link
                  to="/vault"
                  data-testid="mode-badge"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/60 transition-colors"
                  title={t('Open Account Vault', 'Mở Kho Vault tài khoản')}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span className="max-w-[110px] sm:max-w-[150px] truncate">
                    {t(`Vault: ${user?.username || 'Connected'}`, `Vault: ${user?.username || 'Đã kết nối'}`)}
                  </span>
                </Link>
                <Link
                  to="/dashboard"
                  className="hidden md:inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 transition-colors"
                >
                  Dashboard
                </Link>
              </div>
            ) : (
              <span
                data-testid="mode-badge"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700"
              >
                <span className="h-2 w-2 rounded-full bg-blue-500" />
                {t('Local-Only Mode', 'Chế độ Cục bộ (0 Server)')}
              </span>
            )}

            <button
              type="button"
              onClick={toggleLang}
              aria-label="Toggle language"
              data-testid="lang-toggle"
              className="px-2.5 py-1.5 rounded-md text-xs font-semibold border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 transition-colors"
            >
              {lang === 'en' ? 'EN' : 'VI'}
            </button>

            <ThemeToggle />

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-secondary-700 dark:text-secondary-300 hover:bg-secondary-100 dark:hover:bg-secondary-800"
                title={t('Sign out', 'Đăng xuất')}
              >
                <ArrowRightOnRectangleIcon className="h-4 w-4" />
                <span className="hidden md:inline">{t('Sign out', 'Đăng xuất')}</span>
              </button>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center px-3 py-1.5 rounded-md text-xs font-semibold bg-primary-600 text-white hover:bg-primary-700 transition-colors"
              >
                {t('Vault Sign In', 'Đăng nhập Vault')}
              </Link>
            )}
          </div>
        </div>

        {/* 4-Tab Primary Navigation */}
        <nav
          aria-label="Primary"
          className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto border-t border-secondary-100 dark:border-secondary-800/70"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                clsx(
                  'inline-flex items-center gap-2 px-3.5 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors',
                  isActive
                    ? 'border-primary-600 text-primary-600 dark:text-primary-400'
                    : 'border-transparent text-secondary-600 dark:text-secondary-400 hover:text-secondary-900 dark:hover:text-white'
                )
              }
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <Outlet />
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-secondary-200 dark:border-secondary-800 py-4 text-center text-xs text-secondary-500 dark:text-secondary-400">
        {t(
          'Zero-Knowledge Post-Quantum File Encryption · Keys and plaintext never leave your browser.',
          'Mã hóa tệp Zero-Knowledge Kháng Lượng Tử · Khóa và dữ liệu gốc không bao giờ rời khỏi trình duyệt.'
        )}
      </footer>
    </div>
  );
};

export default StudioLayout;
