import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level React ErrorBoundary so unexpected runtime or third-party browser
 * extension DOM mutations never leave users with an unrecoverable white screen.
 */
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled UI error caught by ErrorBoundary:', error, info.componentStack);
  }

  private isVietnamese(): boolean {
    try {
      const saved =
        localStorage.getItem('zkpqc_language') ||
        localStorage.getItem('zk_lang') ||
        localStorage.getItem('language');
      if (saved === 'en') return false;
      if (saved === 'vi') return true;
      return navigator.language.toLowerCase().startsWith('vi');
    } catch {
      return true;
    }
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const vi = this.isVietnamese();
    return (
      <div
        role="alert"
        className="min-h-screen flex items-center justify-center bg-secondary-50 dark:bg-secondary-950 px-4 py-12 text-secondary-900 dark:text-white"
      >
        <div className="max-w-md w-full rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-6 shadow-sm text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center text-xl font-bold">
            !
          </div>
          <h1 className="text-lg font-bold">
            {vi ? 'Đã xảy ra sự cố hiển thị' : 'Something went wrong'}
          </h1>
          <p className="text-sm text-secondary-600 dark:text-secondary-400">
            {vi
              ? 'Giao diện gặp lỗi ngoài ý muốn (có thể do tiện ích trình duyệt). Dữ liệu mã hóa của bạn vẫn an toàn. Hãy tải lại trang để tiếp tục.'
              : 'The interface encountered an unexpected error (possibly caused by a browser extension). Your local encrypted data is safe. Reload to continue.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold transition-colors"
            >
              {vi ? 'Tải lại trang' : 'Reload Page'}
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              className="px-4 py-2 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-sm font-semibold transition-colors"
            >
              {vi ? 'Về trang chủ' : 'Go Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
