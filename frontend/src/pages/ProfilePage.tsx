import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarIcon,
  CheckBadgeIcon,
  Cog6ToothIcon,
  EnvelopeIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { UserService, type UserStats } from '../services/user.service';

const ProfilePage: React.FC = () => {
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [statsError, setStatsError] = useState(false);

  const loadStats = useCallback(async () => {
    setStatsError(false);
    try {
      const res = await UserService.getUserStats();
      setStats(res);
    } catch {
      setStats(null);
      setStatsError(true);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${units[i]}`;
  };

  const displayName = user?.username || 'User';

  return (
    <div className="space-y-5">
        {/* Identity Card */}
        <div className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-16 w-16 rounded-2xl bg-primary-600 text-white text-2xl font-bold flex items-center justify-center shrink-0">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold truncate">{displayName}</h1>
                  {user?.is_verified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                      <CheckBadgeIcon className="h-3.5 w-3.5" />
                      {t('Verified', 'Đã xác thực')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-sm text-secondary-600 dark:text-secondary-400">
                  <EnvelopeIcon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{user?.email || '—'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-secondary-500">
                  <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t('Joined', 'Tham gia từ')} {formatDate(user?.created_at)}
                  </span>
                </div>
              </div>
            </div>

            <Link
              to="/settings"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold transition-colors shrink-0"
            >
              <Cog6ToothIcon className="h-4 w-4" />
              {t('Edit Account & Security', 'Chỉnh sửa & Bảo mật')}
            </Link>
          </div>

          {statsError && (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200"
            >
              <span>
                {t('Could not fetch Vault usage statistics.', 'Không thể tải thống kê dung lượng Vault.')}
              </span>
              <button
                type="button"
                onClick={loadStats}
                className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
              >
                {t('Retry', 'Thử lại')}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-secondary-100 dark:border-secondary-800">
            <div className="p-3.5 rounded-xl bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800">
              <div className="text-xs text-secondary-500">{t('Vault Files', 'Số tệp trong Vault')}</div>
              <div className="text-xl font-bold mt-1">{statsError ? '—' : (stats?.total_files ?? 0)}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800">
              <div className="text-xs text-secondary-500">{t('Encrypted Storage', 'Dung lượng đã lưu')}</div>
              <div className="text-xl font-bold mt-1">{statsError ? '—' : formatBytes(stats?.total_size ?? 0)}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800">
              <div className="text-xs text-secondary-500">{t('Last Sign-In', 'Đăng nhập gần nhất')}</div>
              <div className="text-sm font-semibold mt-1.5">{formatDate(user?.last_login)}</div>
            </div>
          </div>
        </div>

        {/* Real Security Status (reflects actual user.twofa_enabled) */}
        <div className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-6 shadow-sm space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <ShieldCheckIcon className="h-5 w-5 text-primary-600" />
            <span>{t('Account Security Status', 'Trạng thái Bảo mật Tài khoản')}</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 flex items-center justify-between">
              <span className="font-medium">{t('Two-Factor Auth (2FA)', 'Xác thực 2 lớp (2FA)')}</span>
              {user?.twofa_enabled ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-semibold">
                  {t('Enabled', 'Đang bật')}
                </span>
              ) : (
                <Link
                  to="/settings?tab=security"
                  data-testid="profile-enable-2fa-link"
                  className="text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                >
                  {t('Disabled · Turn on →', 'Chưa bật · Bật ngay →')}
                </Link>
              )}
            </div>

            <div className="p-3.5 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 flex items-center justify-between">
              <span className="font-medium">{t('Zero-Knowledge Encryption', 'Mã hóa Zero-Knowledge')}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-semibold">
                {t('Always Active', 'Luôn bật')}
              </span>
            </div>
          </div>
        </div>
    </div>
  );
};

export default ProfilePage;
