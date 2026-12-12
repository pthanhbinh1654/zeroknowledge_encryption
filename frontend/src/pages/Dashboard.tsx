import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  CpuChipIcon,
  DocumentIcon,
  InboxArrowDownIcon,
  LockClosedIcon,
  PaperAirplaneIcon,
  ServerIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import clsx from 'clsx';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { DashboardService } from '../services/dashboard.service';
import LoadingSpinner from '../components/UI/LoadingSpinner';

interface NormalizedDashboardStats {
  totalFiles: number;
  totalSize: number;
  encryptedToday: number;
  algorithmsUsed: Record<string, number>;
  recentFiles: Array<{
    id: string;
    filename: string;
    size: number;
    algorithm: string;
    uploadedAt?: string;
  }>;
}

const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();

  const [stats, setStats] = useState<NormalizedDashboardStats>({
    totalFiles: 0,
    totalSize: 0,
    encryptedToday: 0,
    algorithmsUsed: {},
    recentFiles: [],
  });
  const [health, setHealth] = useState<{
    database: string;
    storage: string;
    security: string;
  }>({
    database: 'healthy',
    storage: 'healthy',
    security: 'healthy',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${units[i]}`;
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const [statsRes, healthRes] = await Promise.allSettled([
        DashboardService.getDashboardStats({ throwOnError: true }),
        DashboardService.getSystemHealth(),
      ]);

      if (statsRes.status === 'rejected') {
        setLoadError(true);
      }

      if (statsRes.status === 'fulfilled') {
        const val: any = statsRes.value || {};
        const algoMap: Record<string, number> = {};
        if (val.encryption_algorithms_used && typeof val.encryption_algorithms_used === 'object') {
          Object.assign(algoMap, val.encryption_algorithms_used);
        }
        if (Array.isArray(val.algorithm_distribution)) {
          for (const row of val.algorithm_distribution) {
            if (row?.algorithm) algoMap[row.algorithm] = Number(row.count || 0);
          }
        }
        const recent = Array.isArray(val.recent_files)
          ? val.recent_files.map((f: any, idx: number) => ({
              id: String(f.id || f.file_id || idx),
              filename: f.original_name || f.filename || 'Encrypted File',
              size: Number(f.file_size || f.original_size || f.size || 0),
              algorithm: f.encryption_algorithm || f.algorithm || 'AES-256-GCM',
              uploadedAt: f.uploaded_at || f.created_at || f.timestamp,
            }))
          : [];

        setStats({
          totalFiles: Number(val.total_files || 0),
          totalSize: Number(val.total_size || 0),
          encryptedToday: Number(val.encrypted_today || 0),
          algorithmsUsed: algoMap,
          recentFiles: recent,
        });
      }

      if (healthRes.status === 'fulfilled') {
        const h: any = healthRes.value || {};
        const toLabel = (v: unknown) => {
          if (typeof v === 'string' && v.trim()) return v;
          if (typeof v === 'boolean') return v ? 'healthy' : 'error';
          return 'healthy';
        };
        setHealth({
          database: toLabel(h.services?.database ?? h.database),
          storage: toLabel(h.services?.storage ?? h.storage),
          security: toLabel(h.services?.encryption ?? h.security),
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const statusBadgeClass = (st: string) =>
    st.toLowerCase() === 'healthy' || st.toLowerCase() === 'connected'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';

  const algoEntries = Object.entries(stats.algorithmsUsed);
  const maxAlgoCount = Math.max(1, ...algoEntries.map(([, c]) => Number(c) || 0));

  return (
    <div className="space-y-5">
      {loadError && !isLoading && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <span>
            {t(
              'Unable to load latest Vault metrics from server. Showing cached or empty counters.',
              'Không thể tải thống kê Vault mới nhất từ máy chủ.'
            )}
          </span>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
          >
            {t('Retry', 'Thử lại')}
          </button>
        </div>
      )}
      {/* Welcome & Quick Workflows */}
      <div className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-secondary-900 dark:text-white">
            {t('Account Overview', 'Tổng quan Vault')}
          </h1>
          <p className="text-xs text-secondary-500 dark:text-secondary-400 mt-0.5">
            {user?.username || user?.email}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold transition-colors"
          >
            <PaperAirplaneIcon className="h-4 w-4" />
            {t('Send Secret', 'Gửi Mật')}
          </Link>
          <Link
            to="/request"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-xs font-semibold transition-colors"
          >
            <InboxArrowDownIcon className="h-4 w-4" />
            {t('Request Files', 'Nhận Tệp Kín')}
          </Link>
          <Link
            to="/offline"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-xs font-semibold transition-colors"
          >
            <LockClosedIcon className="h-4 w-4" />
            {t('Offline .html', 'Tệp Offline')}
          </Link>
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 flex justify-center">
          <LoadingSpinner size="large" />
        </div>
      ) : (
        <>
          {/* 4 Real KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-secondary-500 dark:text-secondary-400">
                <DocumentIcon className="h-4 w-4 text-primary-600" />
                <span>{t('Vault Files', 'Tổng tệp Vault')}</span>
              </div>
              <div data-testid="dashboard-kpi-files" className="text-2xl font-bold mt-2">{stats.totalFiles}</div>
            </div>

            <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-secondary-500 dark:text-secondary-400">
                <ServerIcon className="h-4 w-4 text-emerald-600" />
                <span>{t('Encrypted Storage', 'Dung lượng bản mã')}</span>
              </div>
              <div className="text-2xl font-bold mt-2">{formatFileSize(stats.totalSize)}</div>
            </div>

            <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-secondary-500 dark:text-secondary-400">
                <CpuChipIcon className="h-4 w-4 text-amber-600" />
                <span>{t('Ciphers Used', 'Thuật toán đã dùng')}</span>
              </div>
              <div data-testid="dashboard-kpi-algos" className="text-2xl font-bold mt-2">{algoEntries.length}</div>
            </div>

            <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-secondary-500 dark:text-secondary-400">
                <ShieldCheckIcon className="h-4 w-4 text-blue-600" />
                <span>{t('2FA Protection', 'Bảo vệ 2FA')}</span>
              </div>
              <div className="text-sm font-bold mt-2.5">
                {user?.twofa_enabled ? (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {t('Enabled', 'Đang bật')}
                  </span>
                ) : (
                  <Link
                    to="/settings?tab=security"
                    data-testid="dashboard-enable-2fa-link"
                    className="text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    {t('Off · Enable in Settings →', 'Chưa bật · Bật ngay →')}
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* Two-column: Recent Vault Files + Algorithm Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  {t('Recent Vault Files', 'Tệp Vault gần đây')}
                </h2>
                <Link
                  to="/vault"
                  className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline"
                >
                  {t('Manage all →', 'Quản lý tất cả →')}
                </Link>
              </div>

              {stats.recentFiles.length === 0 ? (
                <div className="py-8 text-center text-sm text-secondary-500 space-y-2">
                  <p>{t('No encrypted files stored in your Vault yet.', 'Chưa có tệp mã hóa nào trong Kho Vault.')}</p>
                  <Link
                    to="/lab"
                    className="inline-block text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline"
                  >
                    {t('Encrypt & save your first file in Crypto Lab →', 'Mã hóa & lưu tệp đầu tiên trong Phòng Lab →')}
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-secondary-100 dark:divide-secondary-800">
                  {stats.recentFiles.map((f) => (
                    <div key={f.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{f.filename}</div>
                        <div className="text-xs text-secondary-500">
                          {formatFileSize(f.size)} · {f.algorithm}
                        </div>
                      </div>
                      <Link
                        to="/vault"
                        className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline shrink-0"
                      >
                        {t('Open', 'Mở')}
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm space-y-4">
              <h2 className="text-base font-semibold">
                {t('Algorithm Usage', 'Thống kê Thuật toán')}
              </h2>

              {algoEntries.length === 0 ? (
                <p className="text-xs text-secondary-500 py-6 text-center">
                  {t('Encrypt files into your Vault to see cipher distribution.', 'Lưu tệp vào Vault để xem tỷ lệ thuật toán.')}
                </p>
              ) : (
                <div className="space-y-3">
                  {algoEntries.map(([algo, count]) => (
                    <div key={algo} className="space-y-1">
                      <div className="flex justify-between text-xs font-medium">
                        <span>{algo}</span>
                        <span className="font-mono text-secondary-500">{count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-secondary-100 dark:bg-secondary-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary-600"
                          style={{ width: `${Math.round((Number(count) / maxAlgoCount) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* System Health */}
          <div className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-sm">
            <h3 className="text-base font-semibold mb-3">
              {t('System Health', 'Tình trạng hệ thống')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex items-center justify-between p-3 rounded-xl bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800">
                <span className="text-xs font-semibold text-secondary-700 dark:text-secondary-300">
                  Database
                </span>
                <span className={clsx('px-2.5 py-0.5 rounded-full text-xs font-semibold border', statusBadgeClass(health.database))}>
                  {health.database}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800">
                <span className="text-xs font-semibold text-secondary-700 dark:text-secondary-300">
                  Storage
                </span>
                <span className={clsx('px-2.5 py-0.5 rounded-full text-xs font-semibold border', statusBadgeClass(health.storage))}>
                  {health.storage}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-secondary-50 dark:bg-secondary-950 border border-secondary-200 dark:border-secondary-800">
                <span className="text-xs font-semibold text-secondary-700 dark:text-secondary-300">
                  Security
                </span>
                <span className={clsx('px-2.5 py-0.5 rounded-full text-xs font-semibold border', statusBadgeClass(health.security))}>
                  {health.security}
                </span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Dashboard;
