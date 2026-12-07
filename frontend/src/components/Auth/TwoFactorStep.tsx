import React, { useState, useEffect, useRef } from 'react';
import { ShieldCheckIcon, ArrowPathIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../../contexts/LanguageContext';

interface TwoFactorStepProps {
  email: string;
  onVerify: (otpCode: string) => Promise<void>;
  onResendOTP: () => Promise<void>;
  onBack?: () => void;
  isLoading: boolean;
  developmentOTP?: string | null;
  errorMessage?: string;
}

const TwoFactorStep: React.FC<TwoFactorStepProps> = ({
  email,
  onVerify,
  onResendOTP,
  onBack,
  isLoading,
  developmentOTP,
  errorMessage,
}) => {
  const { t } = useLanguage();
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [countdown, setCountdown] = useState(60);
  const [canResend, setCanResend] = useState(false);
  const [resendNote, setResendNote] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const otpCode = digits.join('');

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    }
    setCanResend(true);
  }, [countdown]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  const handleVerify = async (code?: string) => {
    const codeToVerify = (code ?? otpCode).replace(/\D/g, '');
    if (codeToVerify.length !== 6) return;

    try {
      await onVerify(codeToVerify);
    } catch {
      setDigits(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
    }
  };

  const handleInputChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (clean.length > 1) {
      const next = clean.slice(0, 6).split('');
      while (next.length < 6) next.push('');
      setDigits(next);
      if (clean.length >= 6) {
        void handleVerify(clean.slice(0, 6));
      } else {
        inputRefs.current[Math.min(5, clean.length)]?.focus();
      }
      return;
    }

    const next = [...digits];
    next[index] = clean;
    setDigits(next);

    if (clean && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    const joined = next.join('');
    if (joined.length === 6) {
      void handleVerify(joined);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = pasted.split('');
    while (next.length < 6) next.push('');
    setDigits(next);
    if (pasted.length === 6) {
      void handleVerify(pasted);
    } else {
      inputRefs.current[Math.min(5, pasted.length)]?.focus();
    }
  };

  const handleQuickFill = () => {
    if (!developmentOTP) return;
    const clean = developmentOTP.replace(/\D/g, '').slice(0, 6);
    const next = clean.split('');
    while (next.length < 6) next.push('');
    setDigits(next);
  };

  const handleResend = async () => {
    if (!canResend) return;
    try {
      await onResendOTP();
      setCountdown(60);
      setCanResend(false);
      setResendNote(true);
      setDigits(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
    } catch {
      // Handled inline by parent errorMessage
    }
  };

  return (
    <div data-testid="twofa-step-card" className="space-y-5">
      <div className="text-center space-y-1">
        <div className="mx-auto flex items-center justify-center w-11 h-11 rounded-full bg-primary-100 dark:bg-primary-950">
          <ShieldCheckIcon className="w-6 h-6 text-primary-600 dark:text-primary-400" />
        </div>
        <h2 className="text-xl font-bold text-secondary-900 dark:text-white">
          {t('Two-Factor Verification', 'Xác thực 2 lớp')}
        </h2>
        <p className="text-xs text-secondary-500 dark:text-secondary-400">
          {t('Enter the 6-digit code sent to', 'Nhập mã 6 số gửi tới')}{' '}
          <span className="font-semibold text-secondary-800 dark:text-secondary-200">{email}</span>
        </p>
      </div>

      {developmentOTP && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg flex items-center justify-between gap-3">
          <p className="text-xs text-amber-900 dark:text-amber-200">
            <strong>{t('Local OTP:', 'Mã OTP thử nghiệm:')}</strong>{' '}
            <code className="font-mono font-bold tracking-wider">{developmentOTP}</code>
          </p>
          <button
            type="button"
            data-testid="twofa-quick-fill-btn"
            onClick={handleQuickFill}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shrink-0 transition-colors"
          >
            {t('Quick fill', 'Điền nhanh')}
          </button>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex justify-center gap-2" onPaste={handlePaste}>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <input
              key={index}
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              data-testid={`twofa-otp-input-${index}`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={1}
              value={digits[index]}
              onChange={(e) => handleInputChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              className="w-11 h-12 text-center text-lg font-semibold border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              disabled={isLoading}
            />
          ))}
        </div>

        {errorMessage && (
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-3 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
            <XCircleIcon className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {resendNote && !errorMessage && (
          <p className="text-xs text-center text-emerald-600 dark:text-emerald-400">
            {t('A new code has been sent.', 'Đã gửi mã mới.')}
          </p>
        )}

        <button
          type="button"
          data-testid="twofa-verify-btn"
          onClick={() => handleVerify()}
          disabled={otpCode.length !== 6 || isLoading}
          className="w-full flex justify-center items-center py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 transition-colors"
        >
          {isLoading ? (
            <>
              <ArrowPathIcon className="animate-spin -ml-1 mr-2 h-4 w-4" />
              {t('Verifying...', 'Đang xác thực...')}
            </>
          ) : (
            t('Verify', 'Xác thực')
          )}
        </button>
      </div>

      <div className="text-center space-y-2 text-xs">
        <p className="text-secondary-500">
          {canResend ? (
            <button
              type="button"
              onClick={handleResend}
              className="font-semibold text-primary-600 dark:text-primary-400 hover:underline"
            >
              {t('Resend code', 'Gửi lại mã')}
            </button>
          ) : (
            <span>{t(`Resend in ${countdown}s`, `Gửi lại sau ${countdown}s`)}</span>
          )}
        </p>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-secondary-500 hover:text-secondary-800 dark:hover:text-secondary-200"
          >
            {t('← Back to sign in', '← Quay lại đăng nhập')}
          </button>
        )}
      </div>
    </div>
  );
};

export default TwoFactorStep;
