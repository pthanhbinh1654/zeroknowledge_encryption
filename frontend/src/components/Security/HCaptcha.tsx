import React, { useRef, useEffect, useState, useCallback } from 'react';
import { ShieldCheckIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

interface HCaptchaProps {
  siteKey: string;
  onVerify: (token: string) => void;
  onError?: (error: string) => void;
  onExpire?: () => void;
  theme?: 'light' | 'dark';
  size?: 'normal' | 'compact';
  tabIndex?: number;
  className?: string;
  disabled?: boolean;
}

interface HCaptchaRenderOptions {
  sitekey: string;
  theme?: 'light' | 'dark';
  size?: 'normal' | 'compact';
  tabindex?: number;
  callback?: (token: string) => void;
  'error-callback'?: (error: string) => void;
  'expired-callback'?: () => void;
}

interface HCaptchaWindow extends Window {
  hcaptcha?: {
    render: (container: string | HTMLElement, options: HCaptchaRenderOptions) => string;
    execute: (widgetId: string) => void;
    reset: (widgetId: string) => void;
    remove: (widgetId: string) => void;
    getResponse?: (widgetId: string) => string;
  };
}

declare const window: HCaptchaWindow;

const HCaptcha: React.FC<HCaptchaProps> = ({
  siteKey,
  onVerify,
  onError,
  onExpire,
  theme = 'light',
  size = 'normal',
  tabIndex,
  className = '',
  disabled = false,
}) => {
  const captchaRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [isLoaded, setIsLoaded] = useState<boolean>(() => Boolean(window.hcaptcha));
  const [error, setError] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState(false);

  const loadHCaptchaScript = useCallback(() => {
    return new Promise<void>((resolve, reject) => {
      if (window.hcaptcha) {
        setIsLoaded(true);
        resolve();
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://js.hcaptcha.com/1/api.js?render=explicit';
      script.async = true;
      script.defer = true;

      script.onload = () => {
        setIsLoaded(true);
        resolve();
      };

      script.onerror = () => {
        reject(new Error('Failed to load hCaptcha script'));
      };

      document.head.appendChild(script);
    });
  }, []);

  useEffect(() => {
    if (!siteKey) {
      console.error('hCaptcha siteKey is required');
      setError('Missing siteKey');
      return;
    }

    let mounted = true;

    const mountWidget = () => {
      if (!mounted || !captchaRef.current || !window.hcaptcha) {
        return;
      }
      if (widgetIdRef.current !== null) {
        return;
      }

      try {
        const renderOptions: HCaptchaRenderOptions = {
          sitekey: siteKey,
          theme,
          size,
          ...(tabIndex !== undefined ? { tabindex: tabIndex } : {}),
          callback: (token: string) => {
            setIsVerified(true);
            setError(null);
            onVerify(token);
          },
          'error-callback': (err: string) => {
            setIsVerified(false);
            setError(err);
            onError?.(err);
          },
          'expired-callback': () => {
            setIsVerified(false);
            onExpire?.();
          },
        };

        const id = window.hcaptcha.render(captchaRef.current, renderOptions);
        widgetIdRef.current = id;
        setIsLoaded(true);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to render hCaptcha';
        setError(errorMessage);
        onError?.(errorMessage);
      }
    };

    if (window.hcaptcha) {
      mountWidget();
    } else {
      console.error('hCaptcha not loaded');
      loadHCaptchaScript()
        .then(() => {
          if (mounted) mountWidget();
        })
        .catch((err) => {
          if (mounted) {
            const errorMessage =
              err instanceof Error ? err.message : 'Failed to load hCaptcha';
            setError(errorMessage);
            onError?.(errorMessage);
          }
        });
    }

    return () => {
      mounted = false;
      if (widgetIdRef.current && window.hcaptcha) {
        try {
          window.hcaptcha.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, theme, size, tabIndex, onVerify, onError, onExpire, loadHCaptchaScript]);

  return (
    <div
      data-testid="hcaptcha-container"
      className={`hcaptcha-container ${disabled ? 'opacity-50 pointer-events-none' : ''} ${className}`.trim()}
    >
      {error ? (
        <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3">
          <div className="flex items-center space-x-2 text-red-600 dark:text-red-400">
            <ExclamationTriangleIcon className="h-5 w-5" />
            <span className="text-sm">hCaptcha lỗi: {error}</span>
          </div>
        </div>
      ) : (
        <>
          {!isLoaded && (
            <div className="flex items-center justify-center p-4 border-2 border-dashed border-gray-300 rounded-lg text-gray-500">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-600 mr-2"></div>
              <span className="text-sm">Đang tải hCaptcha...</span>
            </div>
          )}

          <div ref={captchaRef} className={!isLoaded ? 'hidden' : ''} />

          {isVerified && (
            <div className="flex items-center space-x-2 mt-2 text-green-600">
              <ShieldCheckIcon className="h-4 w-4" />
              <span className="text-xs">Xác thực thành công</span>
            </div>
          )}

          <span className="text-xs text-gray-500 mt-2 block">
            This site is protected by hCaptcha.
          </span>
        </>
      )}
    </div>
  );
};

export default HCaptcha;
