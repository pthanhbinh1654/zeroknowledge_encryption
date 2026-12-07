import React, { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  ChartBarIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  InboxArrowDownIcon,
  KeyIcon,
  LockClosedIcon,
  LockOpenIcon,
  PaperAirplaneIcon,
  ServerStackIcon,
  ShieldCheckIcon,
  UserIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import clsx from 'clsx';
import ThemeToggle from '../ThemeToggle';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';

interface NavEntry {
  to: string;
  end?: boolean;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavEntry[];
}

const StudioLayout: React.FC = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navGroups: NavGroup[] = [
    {
      id: 'handoff',
      title: t('Secure Handoff', 'Giao nhận mật'),
      items: [
        {
          to: '/',
          end: true,
          label: t('Send Secret Link', 'Gửi bí mật tự hủy'),
          hint: t('Burn after reading (#key)', 'Link tự hủy sau lượt mở'),
          icon: PaperAirplaneIcon,
        },
        {
          to: '/request',
          label: t('Request Files', 'Tạo link nhận tệp'),
          hint: t('Post-Quantum dropzone', 'Hộp thư nhận ML-KEM-1024'),
          icon: InboxArrowDownIcon,
        },
      ],
    },
    {
      id: 'files',
      title: t('Local File Encryption', 'Mã hóa tệp cục bộ'),
      items: [
        {
          to: '/offline',
          label: t('Offline Vault (.html)', 'Tệp Offline (.html)'),
          hint: t('Double-click forever, 0 server', 'Tự mở không cần server'),
          icon: DocumentTextIcon,
        },
        {
          to: '/encrypt',
          label: t('Encrypt (.zkenc)', 'Mã hóa (.zkenc)'),
          hint: t('AES / XChaCha / ML-KEM', 'Tùy chỉnh thuật toán & ký số'),
          icon: LockClosedIcon,
        },
        {
          to: '/decrypt',
          label: t('Decrypt & Inspect', 'Giải mã & Kiểm tra'),
          hint: t('Read header & unlock file', 'Đọc header & mở tệp .zkenc'),
          icon: LockOpenIcon,
        },
      ],
    },
    {
      id: 'crypto',
      title: t('Post-Quantum Tools', 'Công cụ Kháng lượng tử'),
      items: [
        {
          to: '/keys',
          label: t('Keys, Sign & Benchmark', 'Khóa, Ký số & Đo PQC'),
          hint: t('FIPS 203/204 & CPU test', 'Sinh khóa, ký rời & đo tốc độ'),
          icon: KeyIcon,
        },
      ],
    },
    {
      id: 'account',
      title: t('Vault & Account', 'Kho Vault & Tài khoản'),
      items: [
        {
          to: '/vault',
          label: t('Encrypted Vault', 'Kho tệp Vault'),
          hint: t('Server-blind cloud storage', 'Lưu bản mã trên server'),
          icon: ServerStackIcon,
        },
        ...(isAuthenticated
          ? [
              {
                to: '/dashboard',
                label: t('Overview', 'Tổng quan'),
                icon: ChartBarIcon,
              },
              {
                to: '/profile',
                label: t('Profile', 'Hồ sơ'),
                icon: UserIcon,
              },
              {
                to: '/settings',
                label: t('Settings & 2FA', 'Cài đặt & 2FA'),
                icon: Cog6ToothIcon,
              },
            ]
          : []),
      ],
    },
  ];

  const resolveBreadcrumb = (): { group: string; page: string } => {
    const p = location.pathname;
    if (p.startsWith('/s/')) {
      return { group: t('Secure Handoff', 'Giao nhận mật'), page: t('Open Secret Link', 'Mở link bí mật') };
    }
    if (p.startsWith('/r/')) {
      return { group: t('Secure Handoff', 'Giao nhận mật'), page: t('Upload to Dropzone', 'Gửi tệp vào hộp thư') };
    }
    if (p.startsWith('/lab')) {
      return { group: t('Post-Quantum Tools', 'Công cụ Kháng lượng tử'), page: t('Crypto Lab', 'Phòng Lab') };
    }
    for (const g of navGroups) {
      for (const item of g.items) {
        if (item.end ? p === item.to || p === '/send' : p.startsWith(item.to)) {
          return { group: g.title, page: item.label };
        }
      }
    }
    return { group: 'ZK-PQC Handoff', page: t('Workspace', 'Không gian làm việc') };
  };

  const breadcrumb = resolveBreadcrumb();

  const renderSidebarNav = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-secondary-200 dark:border-secondary-800 shrink-0">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5 min-w-0"
        >
          <div className="h-8 w-8 rounded-lg bg-primary-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <ShieldCheckIcon className="h-5 w-5" />
          </div>
          <div className="leading-tight truncate">
            <div className="font-bold text-sm tracking-tight text-secondary-900 dark:text-white">
              ZK-PQC Handoff
            </div>
            <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
              {t('Zero-Knowledge · FIPS 203/204', 'Zero-Knowledge · Chuẩn NIST')}
            </div>
          </div>
        </Link>
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-lg text-secondary-500 hover:bg-secondary-100 dark:hover:bg-secondary-800"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav
        aria-label="Primary"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {navGroups.map((group) => (
          <div key={group.id} className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-secondary-400 dark:text-secondary-500">
              {group.title}
            </div>
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  clsx(
                    'group flex items-start gap-2.5 px-2.5 py-2 rounded-lg transition-colors',
                    isActive
                      ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300'
                      : 'text-secondary-700 dark:text-secondary-300 hover:bg-secondary-100 dark:hover:bg-secondary-800/70'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <item.icon
                      className={clsx(
                        'h-4 w-4 mt-0.5 shrink-0',
                        isActive
                          ? 'text-primary-600 dark:text-primary-400'
                          : 'text-secondary-400 group-hover:text-secondary-600 dark:group-hover:text-secondary-200'
                      )}
                    />
                    <div className="min-w-0 leading-tight">
                      <div className="text-[13px] font-semibold truncate">{item.label}</div>
                      {item.hint && (
                        <div className="text-[11px] text-secondary-500 dark:text-secondary-400 truncate mt-0.5">
                          {item.hint}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {/* Sidebar Trust Footer */}
      <div className="p-3 border-t border-secondary-200 dark:border-secondary-800 text-[11px] text-secondary-500 dark:text-secondary-400 bg-secondary-50/70 dark:bg-secondary-950/50">
        <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
          <span>{t('100% Browser Encrypted', 'Mã hóa 100% tại trình duyệt')}</span>
        </div>
        <p className="mt-1 leading-relaxed">
          {t(
            'Plaintext, passwords & private keys never leave your device.',
            'Dữ liệu gốc, mật khẩu & khóa bí mật không bao giờ rời khỏi máy.'
          )}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-secondary-50 dark:bg-secondary-950 text-secondary-900 dark:text-secondary-100 transition-colors">
      {/* Desktop Fixed Sidebar (>= lg) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 z-30">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Slide-Over Drawer (< lg) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-secondary-950/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-secondary-900 shadow-2xl z-10 flex flex-col">
            {renderSidebarNav(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Clean Top Context Header */}
        <header className="sticky top-0 z-20 h-14 border-b border-secondary-200 dark:border-secondary-800 bg-white/95 dark:bg-secondary-900/95 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile menu button + Current section breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              data-testid="mobile-nav-btn"
              className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-lg border border-secondary-200 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 shrink-0"
            >
              <Bars3Icon className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0 truncate">
              <span className="hidden sm:inline text-secondary-400 dark:text-secondary-500 font-medium truncate">
                {breadcrumb.group}
              </span>
              <span className="hidden sm:inline text-secondary-300 dark:text-secondary-700">/</span>
              <span className="font-semibold text-secondary-900 dark:text-white truncate">
                {breadcrumb.page}
              </span>
            </div>
          </div>

          {/* Right Controls — cleanly separated into Account Group | Utility Group */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="flex items-center gap-1.5">
              {isAuthenticated ? (
                <>
                  <Link
                    to="/vault"
                    data-testid="mode-badge"
                    className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/60 transition-colors"
                    title={t('Open Encrypted Vault', 'Mở Kho tệp Vault')}
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="max-w-[90px] sm:max-w-[130px] truncate">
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
                    <span className="hidden sm:inline">{t('Sign out', 'Đăng xuất')}</span>
                  </button>
                </>
              ) : (
                <>
                  <span
                    data-testid="mode-badge"
                    className="hidden sm:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800/70 text-secondary-600 dark:text-secondary-300"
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

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleLang}
                aria-label="Toggle language"
                data-testid="lang-toggle"
                className="h-8 px-2.5 rounded-lg text-xs font-semibold border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-100 dark:hover:bg-secondary-700 transition-colors"
              >
                {lang === 'en' ? 'EN' : 'VI'}
              </button>
              <ThemeToggle />
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default StudioLayout;
