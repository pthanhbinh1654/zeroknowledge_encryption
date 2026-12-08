import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  KeyIcon,
  EyeIcon,
  EyeSlashIcon,
  XCircleIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import TwoFactorStep from '../components/Auth/TwoFactorStep';
import HCaptcha from '../components/Security/HCaptcha';
import ThemeToggle from '../components/ThemeToggle';
import clsx from 'clsx';
import { env } from '../config/env';
import {
  type BilingualMessage,
  msg,
  resolveMsg,
  toFriendlyError,
} from '../utils/userFeedback';

const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuth();
  const { lang, toggleLang, t } = useLanguage();

  const [formData, setFormData] = useState({ email: '', password: '' });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<BilingualMessage | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState<number>(Date.now());
  const [showCaptcha, setShowCaptcha] = useState(false);
  const isCaptchaEnabled = Boolean(env.HCAPTCHA_SITE_KEY);
  const [failedAttempts, setFailedAttempts] = useState(0);

  // 2FA state
  const [show2FA, setShow2FA] = useState(false);
  const [developmentOTP, setDevelopmentOTP] = useState<string | null>(null);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.email.trim()) {
      setError(msg('Please enter your email address.', 'Vui lòng nhập email.'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      setError(msg('Please enter a valid email address.', 'Email chưa đúng định dạng.'));
      return;
    }
    if (!formData.password) {
      setError(msg('Please enter your password.', 'Vui lòng nhập mật khẩu.'));
      return;
    }
    if (isCaptchaEnabled && showCaptcha && !captchaToken) {
      setError(msg('Please complete the verification check.', 'Vui lòng hoàn thành bước xác minh.'));
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      const response = await login({
        email: formData.email.trim(),
        password: formData.password,
        captcha_token: captchaToken,
        require_otp: false,
      } as any);

      if (response.success && response.access_token) {
        navigate('/dashboard', { replace: true });
      } else if (response.require_otp) {
        setShow2FA(true);
        setDevelopmentOTP((response as any).development_otp || null);
      } else if ((response as any)?.require_verification) {
        navigate('/verify-email', {
          state: {
            email: (response as any).email || formData.email,
            developmentOtp: (response as any).development_otp || null,
          },
          replace: true,
        });
      } else {
        setError(msg('Sign-in failed. Please try again.', 'Đăng nhập chưa thành công. Vui lòng thử lại.'));
      }
    } catch (err: any) {
      if (err?.response?.status === 401) {
        const nextFailed = failedAttempts + 1;
        setFailedAttempts(nextFailed);
        if (nextFailed >= 3 && isCaptchaEnabled) {
          setShowCaptcha(true);
        }
      } else if (err?.response?.status === 429 && isCaptchaEnabled) {
        setShowCaptcha(true);
      }
      // Single inline error only (no duplicate toast) — updates dynamically with EN/VI
      setError(toFriendlyError(err, 'auth'));
      setCaptchaToken(null);
      setCaptchaKey(Date.now());
    } finally {
      setIsLoading(false);
    }
  };

  const handle2FAVerify = async (otpCode: string) => {
    try {
      setIsLoading(true);
      setError(null);

      const response = await login({
        email: formData.email.trim(),
        password: formData.password,
        otp_code: otpCode,
        require_otp: true,
      } as any);

      if (response.success && response.access_token) {
        navigate('/dashboard', { replace: true });
      } else {
        const errMsg = msg('Incorrect verification code.', 'Mã xác thực chưa đúng.');
        setError(errMsg);
        throw new Error(errMsg.en);
      }
    } catch (err: any) {
      setError(toFriendlyError(err, 'auth'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOTP = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await login({
        email: formData.email.trim(),
        password: formData.password,
        require_otp: true,
      } as any);

      if (response.require_otp) {
        setDevelopmentOTP((response as any).development_otp || null);
      } else {
        throw new Error('Could not resend code');
      }
    } catch (err: any) {
      setError(toFriendlyError(err, 'auth'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const handleBackToLogin = () => {
    setShow2FA(false);
    setDevelopmentOTP(null);
    setError(null);
  };

  const errorText = resolveMsg(error, lang);

  return (
    <div className="min-h-screen relative flex items-center justify-center bg-secondary-50 dark:bg-secondary-950 py-12 px-4">
      <div className="absolute top-4 right-4 flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleLang}
          className="h-8 px-2.5 rounded-lg text-xs font-semibold border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-100 dark:hover:bg-secondary-700"
        >
          {lang === 'en' ? 'EN' : 'VI'}
        </button>
        <ThemeToggle />
      </div>

      <div className="max-w-md w-full">
        <div className="text-center mb-6">
          <div className="mx-auto h-12 w-12 bg-primary-100 dark:bg-primary-950 rounded-xl flex items-center justify-center mb-3">
            <KeyIcon className="h-6 w-6 text-primary-600 dark:text-primary-400" />
          </div>
          <h1 className="text-2xl font-bold text-secondary-900 dark:text-white">
            {t('Sign In', 'Đăng nhập')}
          </h1>
        </div>

        <div className="bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 rounded-2xl shadow-sm p-6 sm:p-8">
          {show2FA ? (
            <TwoFactorStep
              email={formData.email}
              onVerify={handle2FAVerify}
              onResendOTP={handleResendOTP}
              onBack={handleBackToLogin}
              isLoading={isLoading}
              developmentOTP={developmentOTP}
              errorMessage={errorText}
            />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  className={clsx(
                    'w-full px-3.5 py-2.5 border rounded-lg text-sm bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500',
                    error ? 'border-red-400 dark:border-red-600' : 'border-secondary-300 dark:border-secondary-700'
                  )}
                  placeholder={t('Enter your email', 'Nhập email của bạn')}
                  autoComplete="email"
                  disabled={isLoading}
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                  {t('Password', 'Mật khẩu')}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    name="password"
                    value={formData.password}
                    onChange={handleInputChange}
                    className={clsx(
                      'w-full px-3.5 py-2.5 pr-10 border rounded-lg text-sm bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500',
                      error ? 'border-red-400 dark:border-red-600' : 'border-secondary-300 dark:border-secondary-700'
                    )}
                    placeholder={t('Enter password', 'Nhập mật khẩu')}
                    autoComplete="current-password"
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-secondary-400 hover:text-secondary-700 dark:hover:text-secondary-200"
                    disabled={isLoading}
                  >
                    {showPassword ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Single inline error (no duplicate toast) */}
              {errorText && (
                <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-3 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
                  <XCircleIcon className="h-4 w-4 shrink-0" />
                  <span>{errorText}</span>
                </div>
              )}

              {isCaptchaEnabled && showCaptcha && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs text-secondary-600 dark:text-secondary-400">
                    <ShieldCheckIcon className="h-4 w-4" />
                    <span>{t('Security check', 'Xác minh bảo mật')}</span>
                  </div>
                  <HCaptcha
                    key={captchaKey}
                    siteKey={env.HCAPTCHA_SITE_KEY}
                    onVerify={(token) => {
                      setCaptchaToken(token);
                      setError(null);
                    }}
                    onError={() => {
                      setCaptchaToken(null);
                      setError(msg('Verification failed. Please retry.', 'Xác minh thất bại. Vui lòng thử lại.'));
                    }}
                    onExpire={() => {
                      setCaptchaToken(null);
                      setError(msg('Verification expired. Please retry.', 'Xác minh hết hạn. Vui lòng thử lại.'));
                    }}
                    theme="light"
                    size="normal"
                    disabled={isLoading}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white transition-colors"
              >
                {isLoading ? t('Signing in...', 'Đang đăng nhập...') : t('Sign In', 'Đăng nhập')}
              </button>

              <div className="text-center space-y-2 pt-2 text-xs text-secondary-600 dark:text-secondary-400">
                <p>
                  {t("Don't have an account?", 'Chưa có tài khoản?')}{' '}
                  <Link to="/register" className="font-semibold text-primary-600 dark:text-primary-400 hover:underline">
                    {t('Sign up', 'Đăng ký ngay')}
                  </Link>
                </p>
                <p>
                  <Link to="/forgot-password" className="font-medium hover:underline">
                    {t('Forgot password?', 'Quên mật khẩu?')}
                  </Link>
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
