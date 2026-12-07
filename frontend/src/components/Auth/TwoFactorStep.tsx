import React, { useState, useEffect, useRef } from 'react';
import { ShieldCheckIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface TwoFactorStepProps {
  email: string;
  onVerify: (otpCode: string) => Promise<void>;
  onResendOTP: () => Promise<void>;
  onBack?: () => void;
  isLoading: boolean;
  developmentOTP?: string | null;
}

const TwoFactorStep: React.FC<TwoFactorStepProps> = ({
  email,
  onVerify,
  onResendOTP,
  onBack,
  isLoading,
  developmentOTP,
}) => {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [countdown, setCountdown] = useState(60);
  const [canResend, setCanResend] = useState(false);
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
    if (codeToVerify.length !== 6) {
      toast.error('Vui lòng nhập đầy đủ 6 chữ số');
      return;
    }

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
      // Handle paste or autofill into a single box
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
      setDigits(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
      toast.success('Mã OTP mới đã được gửi');
    } catch {
      toast.error('Không thể gửi lại mã OTP');
    }
  };

  return (
    <div data-testid="twofa-step-card" className="space-y-6">
      {/* Header */}
      <div className="text-center">
        <div className="mx-auto flex items-center justify-center w-12 h-12 rounded-full bg-primary-100 dark:bg-primary-900">
          <ShieldCheckIcon className="w-6 h-6 text-primary-600 dark:text-primary-400" />
        </div>
        <h2 className="mt-4 text-2xl font-bold text-secondary-900 dark:text-white">
          Xác thực hai yếu tố
        </h2>
        <p className="mt-2 text-sm text-secondary-600 dark:text-secondary-400">
          Chúng tôi đã gửi mã xác thực 6 chữ số đến email
        </p>
        <p className="font-medium text-primary-600 dark:text-primary-400">
          {email}
        </p>
      </div>

      {/* Development / 0-SMTP OTP Display */}
      {developmentOTP && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg flex items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <strong>Mã OTP cục bộ (0-SMTP):</strong>{' '}
            <code className="font-mono font-bold tracking-wider">{developmentOTP}</code>
          </p>
          <button
            type="button"
            data-testid="twofa-quick-fill-btn"
            onClick={handleQuickFill}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shrink-0 transition-colors"
          >
            Điền nhanh
          </button>
        </div>
      )}

      {/* OTP Input */}
      <div className="space-y-4">
        <div className="flex justify-center space-x-2.5 sm:space-x-3" onPaste={handlePaste}>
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
              className="w-11 h-12 sm:w-12 text-center text-lg font-semibold border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-700 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              disabled={isLoading}
            />
          ))}
        </div>

        {/* Verify Button */}
        <button
          type="button"
          data-testid="twofa-verify-btn"
          onClick={() => handleVerify()}
          disabled={otpCode.length !== 6 || isLoading}
          className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isLoading ? (
            <>
              <ArrowPathIcon className="animate-spin -ml-1 mr-2 h-4 w-4" />
              Đang xác thực...
            </>
          ) : (
            'Xác thực'
          )}
        </button>
      </div>

      {/* Resend OTP */}
      <div className="text-center space-y-3">
        <p className="text-sm text-secondary-600 dark:text-secondary-400">
          Không nhận được mã?{' '}
          {canResend ? (
            <button
              type="button"
              onClick={handleResend}
              className="font-medium text-primary-600 dark:text-primary-400 hover:text-primary-500 dark:hover:text-primary-300"
            >
              Gửi lại
            </button>
          ) : (
            <span className="text-secondary-500 dark:text-secondary-400">
              Gửi lại sau {countdown}s
            </span>
          )}
        </p>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-sm text-secondary-500 dark:text-secondary-400 hover:text-secondary-700 dark:hover:text-secondary-300"
          >
            ← Quay lại đăng nhập
          </button>
        )}
      </div>
    </div>
  );
};

export default TwoFactorStep;
