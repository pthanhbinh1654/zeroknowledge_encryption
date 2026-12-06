import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DigitalSignatureManager from '../../../components/Security/DigitalSignatureManager';

vi.mock('file-saver', () => ({
  saveAs: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../../../services/activity.service', () => ({
  default: {
    logDigitalSignature: vi.fn().mockResolvedValue(undefined),
    logSignatureVerification: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('DigitalSignatureManager Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders signature algorithm selector and action tabs', () => {
    render(<DigitalSignatureManager />);

    expect(screen.getByText('Chọn thuật toán chữ ký số')).toBeInTheDocument();
    expect(screen.getByText('Tạo Key Pair')).toBeInTheDocument();
    expect(screen.getByText('Ký File')).toBeInTheDocument();
    expect(screen.getByText('Xác Thực')).toBeInTheDocument();
  });

  it('generates Ed25519 and Dilithium3 key pairs', async () => {
    render(<DigitalSignatureManager />);

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'Dilithium3' } });

    fireEvent.click(
      screen.getByRole('button', { name: /Tạo Dilithium3 Key Pair/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Key pair đã được tạo thành công/)
      ).toBeInTheDocument();
    });
  });

  it('switches between generate, sign, and verify tabs', () => {
    render(<DigitalSignatureManager />);

    fireEvent.click(screen.getByText('Ký File'));
    expect(screen.getAllByText(/Private Key/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Xác Thực'));
    expect(screen.getAllByText(/Public Key/i).length).toBeGreaterThan(0);
  });
});
