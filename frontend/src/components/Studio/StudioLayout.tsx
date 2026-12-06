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
      <header className="sticky top-0 z-30 border-b border-secondary-200 dark:border-secondary-800 bg-white/95 dark:bg-secondary-900/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-primary-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <ShieldCheckIcon className="h-5 w-5" />
            </div>
            <div className="leading-tight truncate">
              <div className="font-bold text-base tracking-tight text-secondary-900 dark:text-white">
                ZK-PQC Handoff
              </div>
              <div className="hidden sm:block text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                {t(
                  'Zero-Knowledge Secure Handoff · Browser Encrypted',
                  'Giao Nhận Mật Zero-Knowledge · Mã Hóa 100% Trình Duyệt'
                )}
              </div>
            </div>
          </Link>

          {/* Right Controls — cleanly separated into Account Group | Utility Group */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Group 1: Account / Vault */}
            <div className="flex items-center gap-1.5">
              {isAuthenticated ? (
                <>
                  <Link
                    to="/vault"
                    data-testid="mode-badge"
                    className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/60 transition-colors"
                    title={t('Manage Vault & Account', 'Mở Kho Vault & Tài khoản')}
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="max-w-[96px] sm:max-w-[140px] truncate">
                      {t(`Vault: ${user?.username || 'Account'}`, `Vault: ${user?.username || 'Tài khoản'}`)}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg text-xs font-semibold border border-secondary-200 dark:border-secondary-700 text-secondary-700 dark:text-secondary-300 hover:bg-secondary-100 dark:hover:bg-secondary-800 transition-colors"
                    title={t('Sign out', 'Đăng xuất')}
                  >
                    <ArrowRightOnRectangleIcon className="h-4 w-4" />
                    <span className="hidden md:inline">{t('Sign out', 'Đăng xuất')}</span>
                  </button>
                </>
              ) : (
                <>
                  <span
                    data-testid="mode-badge"
                    className="hidden md:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800/70 text-secondary-600 dark:text-secondary-300"
                  >
                    <span className="h-2 w-2 rounded-full bg-blue-500" />
                    {t('Local-Only Mode', 'Chế độ Cục bộ (0 Server)')}
                  </span>
                  <Link
                    to="/login"
                    className="h-8 inline-flex items-center px-3 rounded-lg text-xs font-semibold bg-primary-600 text-white hover:bg-primary-700 transition-colors shadow-sm"
                  >
                    {t('Vault Sign In', 'Đăng nhập Vault')}
                  </Link>
                </>
              )}
            </div>

            <div className="h-5 w-px bg-secondary-200 dark:bg-secondary-700" aria-hidden="true" />

            {/* Group 2: Language & Theme utilities */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleLang}
                aria-label="Toggle language"
                data-testid="lang-toggle"
                className="h-8 px-2.5 rounded-lg text-xs font-semibold border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 transition-colors"
              >
                {lang === 'en' ? 'EN' : 'VI'}
              </button>
              <ThemeToggle />
            </div>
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
                  'inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors',
                  isActive
                    ? 'border-primary-600 text-primary-600 dark:text-primary-400'
                    : 'border-transparent text-secondary-600 dark:text-secondary-400 hover:text-secondary-900 dark:hover:text-white'
                )
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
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
      <footer className="border-t border-secondary-200 dark:border-secondary-800 py-4 px-4 text-center text-xs text-secondary-500 dark:text-secondary-400">
        {t(
          'Zero-Knowledge Post-Quantum File Encryption · Keys and plaintext never leave your browser.',
          'Mã hóa tệp Zero-Knowledge Kháng Lượng Tử · Khóa và dữ liệu gốc không bao giờ rời khỏi trình duyệt.'
        )}
      </footer>
    </div>
  );
};

export default StudioLayout;
