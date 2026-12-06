import React, { act } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HCaptcha from '../../../components/Security/HCaptcha';

describe('HCaptcha Component', () => {
  const mockExecute = vi.fn();
  const mockReset = vi.fn();
  const mockRemove = vi.fn();
  const mockRender = vi.fn().mockReturnValue('mock-widget-id');

  const defaultProps = {
    siteKey: 'test-site-key',
    onVerify: vi.fn(),
    onError: vi.fn(),
    onExpire: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'hcaptcha', {
      value: {
        execute: mockExecute,
        reset: mockReset,
        remove: mockRemove,
        render: mockRender,
      },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders hCaptcha container', () => {
    render(<HCaptcha {...defaultProps} />);
    expect(screen.getByTestId('hcaptcha-container')).toBeInTheDocument();
  });

  it('calls onVerify when captcha is solved', async () => {
    const onVerify = vi.fn();
    render(<HCaptcha {...defaultProps} onVerify={onVerify} />);

    await waitFor(() => {
      expect(mockRender).toHaveBeenCalled();
    });

    const renderOptions = mockRender.mock.calls[0][1];
    act(() => {
      renderOptions.callback('mock-captcha-token');
    });

    expect(onVerify).toHaveBeenCalledWith('mock-captcha-token');
  });

  it('calls onError when captcha fails', async () => {
    const onError = vi.fn();
    render(<HCaptcha {...defaultProps} onError={onError} />);

    await waitFor(() => {
      expect(mockRender).toHaveBeenCalled();
    });

    const renderOptions = mockRender.mock.calls[0][1];
    act(() => {
      renderOptions['error-callback']('network-error');
    });

    expect(onError).toHaveBeenCalledWith('network-error');
  });

  it('calls onExpire when captcha expires', async () => {
    const onExpire = vi.fn();
    render(<HCaptcha {...defaultProps} onExpire={onExpire} />);

    await waitFor(() => {
      expect(mockRender).toHaveBeenCalled();
    });

    const renderOptions = mockRender.mock.calls[0][1];
    act(() => {
      renderOptions['expired-callback']();
    });

    expect(onExpire).toHaveBeenCalled();
  });

  it('handles disabled state and custom className', () => {
    render(
      <HCaptcha
        {...defaultProps}
        disabled={true}
        className="custom-captcha-class"
      />
    );

    const container = screen.getByTestId('hcaptcha-container');
    expect(container).toHaveClass('opacity-50', 'pointer-events-none', 'custom-captcha-class');
  });

  it('applies custom theme, size, and tabIndex', () => {
    render(
      <HCaptcha {...defaultProps} theme="dark" size="compact" tabIndex={5} />
    );

    expect(mockRender).toHaveBeenCalledWith(
      expect.any(Element),
      expect.objectContaining({
        sitekey: 'test-site-key',
        theme: 'dark',
        size: 'compact',
        tabindex: 5,
      })
    );
  });

  it('cleans up widget on unmount', () => {
    const { unmount } = render(<HCaptcha {...defaultProps} />);
    unmount();
    expect(mockRemove).toHaveBeenCalledWith('mock-widget-id');
  });

  it('validates required siteKey prop', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<HCaptcha {...defaultProps} siteKey="" />);
    expect(errorSpy).toHaveBeenCalledWith('hCaptcha siteKey is required');
    errorSpy.mockRestore();
  });
});
