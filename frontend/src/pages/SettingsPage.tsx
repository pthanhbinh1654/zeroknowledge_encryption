import React, { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';
import {
  UserIcon,
  ShieldCheckIcon,
  BellIcon,
  PaintBrushIcon,
  KeyIcon,
  EyeIcon,
  EyeSlashIcon,
} from '@heroicons/react/24/outline';
import clsx from 'clsx';
import { UserService, type UserProfile, type UserSettings } from '../services/user.service';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import AccountSubNav from '../components/Studio/AccountSubNav';
import LoadingSpinner from '../components/UI/LoadingSpinner';

type SettingsTab = 'profile' | 'security' | 'notifications' | 'preferences';

const SettingsPage: React.FC = () => {
  const { refreshProfile } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const { theme, setTheme } = useTheme();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [userSettings, setUserSettings] = useState<UserSettings | null>(null);

  const [profileForm, setProfileForm] = useState({
    username: '',
    email: '',
  });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });

  useEffect(() => {
    const loadUserData = async () => {
      try {
        setIsLoading(true);
        const profile = await UserService.getCurrentUser();
        setUserProfile(profile);
        setProfileForm({
          username: profile.username,
          email: profile.email || '',
        });

        try {
          const settings = await UserService.getUserSettings();
          setUserSettings(settings);
        } catch {
          setUserSettings({
            notifications: {
              email_enabled: true,
              security_alerts: true,
              activity_summary: false,
            },
            security: {
              session_timeout: 30,
              require_2fa: false,
              login_notifications: true,
            },
            preferences: {
              theme: 'dark',
              language: lang,
              timezone: 'Asia/Ho_Chi_Minh',
            },
          });
        }
      } catch {
        toast.error(t('Could not load account settings', 'Không thể tải thông tin tài khoản'));
      } finally {
        setIsLoading(false);
      }
    };

    loadUserData();
  }, [lang, t]);

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      const success = await UserService.updateProfile({
        username: profileForm.username.trim(),
        email: profileForm.email.trim(),
      });
      if (success) {
        toast.success(t('Profile updated successfully', 'Cập nhật thông tin thành công'));
        const updatedProfile = await UserService.getCurrentUser();
        setUserProfile(updatedProfile);
        await refreshProfile();
      } else {
        toast.error(t('Could not update profile', 'Không thể cập nhật thông tin'));
      }
    } catch {
      toast.error(t('Error updating profile', 'Có lỗi xảy ra khi cập nhật thông tin'));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword.length < 8) {
      toast.error(t('New password must be at least 8 characters', 'Mật khẩu mới cần tối thiểu 8 ký tự'));
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error(t('Password confirmation does not match', 'Mật khẩu xác nhận không khớp'));
      return;
    }

    try {
      setIsSaving(true);
      const success = await UserService.changePassword(
        passwordForm.currentPassword,
        passwordForm.newPassword
      );
      if (success) {
        toast.success(t('Password changed successfully', 'Đổi mật khẩu thành công'));
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      } else {
        toast.error(t('Could not change password', 'Không thể đổi mật khẩu'));
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || t('Failed to change password', 'Có lỗi xảy ra khi đổi mật khẩu'));
    } finally {
      setIsSaving(false);
    }
  };

  const handle2FAToggle = async () => {
    if (!userProfile) return;
    try {
      setIsSaving(true);
      const nextVal = !userProfile.twofa_enabled;
      const result = await UserService.toggle2FA(nextVal);
      if (result.success) {
        setUserProfile({ ...userProfile, twofa_enabled: nextVal });
        await refreshProfile();
        toast.success(
          nextVal
            ? t('Two-factor authentication enabled', 'Đã bật xác thực 2 yếu tố')
            : t('Two-factor authentication disabled', 'Đã tắt xác thực 2 yếu tố')
        );
      } else {
        toast.error(t('Could not toggle 2FA', 'Không thể thay đổi cài đặt 2FA'));
      }
    } catch {
      toast.error(t('Error updating 2FA', 'Có lỗi xảy ra khi thay đổi 2FA'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleNotificationToggle = async (
    key: 'email_enabled' | 'security_alerts' | 'activity_summary'
  ) => {
    if (!userSettings) return;
    try {
      setIsSaving(true);
      const currentValue = Boolean(userSettings.notifications?.[key]);
      const newNotifications = {
        ...userSettings.notifications,
        [key]: !currentValue,
      };
      const ok = await UserService.updateUserSettings({ notifications: newNotifications });
      if (ok) {
        setUserSettings((prev) => (prev ? { ...prev, notifications: newNotifications } : null));
        toast.success(t('Notification preference saved', 'Đã lưu cài đặt thông báo'));
      }
    } catch {
      toast.error(t('Could not update notification settings', 'Không thể lưu cài đặt thông báo'));
    } finally {
      setIsSaving(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; name: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'profile', name: t('Profile', 'Thông tin cá nhân'), icon: UserIcon },
    { id: 'security', name: t('Security & 2FA', 'Bảo mật & 2FA'), icon: ShieldCheckIcon },
    { id: 'notifications', name: t('Notifications', 'Thông báo'), icon: BellIcon },
    { id: 'preferences', name: t('Preferences', 'Giao diện & Ngôn ngữ'), icon: PaintBrushIcon },
  ];

  return (
    <div className="space-y-5">
      <AccountSubNav />

      {isLoading ? (
        <div className="py-12 flex justify-center">
          <LoadingSpinner size="large" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Sidebar tabs */}
          <div className="lg:col-span-3">
            <nav className="rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-2 shadow-sm flex lg:flex-col gap-1 overflow-x-auto">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={clsx(
                    'flex items-center gap-2.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap transition-colors',
                    activeTab === tab.id
                      ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300'
                      : 'text-secondary-600 dark:text-secondary-400 hover:bg-secondary-100 dark:hover:bg-secondary-800'
                  )}
                >
                  <tab.icon className="h-4 w-4 shrink-0" />
                  <span>{tab.name}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* Content panel */}
          <div className="lg:col-span-9 rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 sm:p-6 shadow-sm">
            {activeTab === 'profile' && userProfile && (
              <form onSubmit={handleProfileUpdate} className="space-y-4 max-w-xl">
                <div>
                  <h1 className="text-lg font-bold">{t('Profile Settings', 'Cài đặt Hồ sơ')}</h1>
                  <p className="text-xs text-secondary-500 mt-0.5">
                    {t('Update your display username and contact email.', 'Cập nhật tên hiển thị và email tài khoản Vault.')}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    {t('Username', 'Tên người dùng')}
                  </label>
                  <input
                    type="text"
                    value={profileForm.username}
                    onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                    className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">Email</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                >
                  {isSaving ? t('Saving...', 'Đang lưu...') : t('Save Profile', 'Cập nhật thông tin')}
                </button>
              </form>
            )}

            {activeTab === 'security' && userProfile && (
              <div className="space-y-6 max-w-xl">
                <div>
                  <h1 className="text-lg font-bold">{t('Security & 2FA', 'Cài đặt Bảo mật')}</h1>
                  <p className="text-xs text-secondary-500 mt-0.5">
                    {t('Protect your Self-Hosted Vault login with 2FA and a strong password.', 'Bảo vệ tài khoản Vault bằng xác thực 2 lớp và mật khẩu mạnh.')}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold">
                      {t('Two-Factor Authentication (2FA)', 'Xác thực 2 yếu tố (2FA)')}
                    </h3>
                    <p className="text-xs text-secondary-500 mt-0.5">
                      {t('Require a one-time code when signing into your Vault.', 'Yêu cầu mã OTP bổ sung khi đăng nhập vào Vault.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="toggle-2fa-btn"
                    onClick={handle2FAToggle}
                    disabled={isSaving}
                    className={clsx(
                      'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
                      userProfile.twofa_enabled ? 'bg-primary-600' : 'bg-secondary-300 dark:bg-secondary-700'
                    )}
                  >
                    <span
                      className={clsx(
                        'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                        userProfile.twofa_enabled ? 'translate-x-6' : 'translate-x-1'
                      )}
                    />
                  </button>
                </div>

                <form onSubmit={handlePasswordChange} className="space-y-4 pt-2 border-t border-secondary-100 dark:border-secondary-800">
                  <h3 className="text-sm font-semibold">{t('Change Password', 'Đổi mật khẩu')}</h3>

                  {(
                    [
                      { key: 'current', field: 'currentPassword', label: t('Current Password', 'Mật khẩu hiện tại') },
                      { key: 'new', field: 'newPassword', label: t('New Password', 'Mật khẩu mới') },
                      { key: 'confirm', field: 'confirmPassword', label: t('Confirm New Password', 'Xác nhận mật khẩu mới') },
                    ] as const
                  ).map((row) => (
                    <div key={row.key}>
                      <label className="block text-xs font-semibold mb-1.5">{row.label}</label>
                      <div className="relative">
                        <input
                          type={showPasswords[row.key] ? 'text' : 'password'}
                          value={passwordForm[row.field]}
                          onChange={(e) => setPasswordForm({ ...passwordForm, [row.field]: e.target.value })}
                          className="w-full rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 pl-3 pr-10 py-2 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowPasswords({ ...showPasswords, [row.key]: !showPasswords[row.key] })
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-secondary-400 hover:text-secondary-700"
                        >
                          {showPasswords[row.key] ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  ))}

                  <button
                    type="submit"
                    disabled={
                      isSaving ||
                      !passwordForm.currentPassword ||
                      !passwordForm.newPassword ||
                      !passwordForm.confirmPassword
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                  >
                    <KeyIcon className="h-4 w-4" />
                    {t('Update Password', 'Đổi mật khẩu')}
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'notifications' && userSettings && (
              <div className="space-y-4 max-w-xl">
                <div>
                  <h1 className="text-lg font-bold">{t('Notification Preferences', 'Cài đặt Thông báo')}</h1>
                  <p className="text-xs text-secondary-500 mt-0.5">
                    {t('Choose which email alerts your Self-Hosted server sends.', 'Chọn các thông báo email khi bật SMTP trên server.')}
                  </p>
                </div>

                {(
                  [
                    {
                      key: 'email_enabled',
                      title: t('Login Alerts', 'Thông báo đăng nhập'),
                      desc: t('Email when a new session signs into your Vault.', 'Gửi email khi có phiên đăng nhập mới.'),
                    },
                    {
                      key: 'security_alerts',
                      title: t('Security & Password Alerts', 'Cảnh báo bảo mật & đổi mật khẩu'),
                      desc: t('Email on password changes or suspicious login attempts.', 'Gửi email khi đổi mật khẩu hoặc có đăng nhập bất thường.'),
                    },
                    {
                      key: 'activity_summary',
                      title: t('Vault Activity Summary', 'Tóm tắt hoạt động Vault'),
                      desc: t('Periodic digest of encrypted file uploads and downloads.', 'Gửi báo cáo tổng hợp hoạt động tải lên/xuống định kỳ.'),
                    },
                  ] as const
                ).map((item) => {
                  const enabled = Boolean(userSettings.notifications?.[item.key]);
                  return (
                    <div
                      key={item.key}
                      className="p-4 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-semibold">{item.title}</p>
                        <p className="text-xs text-secondary-500 mt-0.5">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        data-testid={`notif-toggle-${item.key}`}
                        onClick={() => handleNotificationToggle(item.key)}
                        disabled={isSaving}
                        className={clsx(
                          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
                          enabled ? 'bg-primary-600' : 'bg-secondary-300 dark:bg-secondary-700'
                        )}
                      >
                        <span
                          className={clsx(
                            'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                            enabled ? 'translate-x-6' : 'translate-x-1'
                          )}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'preferences' && (
              <div className="space-y-5 max-w-xl">
                <div>
                  <h1 className="text-lg font-bold">{t('Appearance & Language', 'Giao diện & Ngôn ngữ')}</h1>
                  <p className="text-xs text-secondary-500 mt-0.5">
                    {t('Applied immediately across all Handoff and Crypto Lab pages.', 'Áp dụng tức thì trên toàn bộ ứng dụng.')}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">{t('Language', 'Ngôn ngữ hiển thị')}</div>
                    <div className="text-xs text-secondary-500">{t('English or Vietnamese', 'Tiếng Anh hoặc Tiếng Việt')}</div>
                  </div>
                  <div className="inline-flex rounded-lg bg-secondary-200/70 dark:bg-secondary-800 p-1">
                    {(['en', 'vi'] as const).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setLang(code)}
                        className={clsx(
                          'px-3 py-1 rounded-md text-xs font-semibold transition-colors',
                          lang === code
                            ? 'bg-white dark:bg-secondary-900 text-primary-600 dark:text-primary-400 shadow-sm'
                            : 'text-secondary-600 dark:text-secondary-400'
                        )}
                      >
                        {code === 'en' ? 'English' : 'Tiếng Việt'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">{t('Theme', 'Giao diện Sáng / Tối')}</div>
                    <div className="text-xs text-secondary-500">{t('Switch between light and dark mode', 'Chuyển đổi chế độ sáng hoặc tối')}</div>
                  </div>
                  <div className="inline-flex rounded-lg bg-secondary-200/70 dark:bg-secondary-800 p-1">
                    {(['light', 'dark'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setTheme(mode)}
                        className={clsx(
                          'px-3 py-1 rounded-md text-xs font-semibold transition-colors',
                          theme === mode
                            ? 'bg-white dark:bg-secondary-900 text-primary-600 dark:text-primary-400 shadow-sm'
                            : 'text-secondary-600 dark:text-secondary-400'
                        )}
                      >
                        {mode === 'light' ? t('Light', 'Sáng') : t('Dark', 'Tối')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SettingsPage;
