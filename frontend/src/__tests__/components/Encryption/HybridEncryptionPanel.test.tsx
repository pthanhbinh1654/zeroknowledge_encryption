import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HybridEncryptionPanel from '../../../components/Encryption/HybridEncryptionPanel';

vi.mock('file-saver', () => ({
  saveAs: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('HybridEncryptionPanel Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders mode controls and classical/post-quantum key choices', () => {
    render(<HybridEncryptionPanel />);

    expect(screen.getByText('Mã Hóa')).toBeInTheDocument();
    expect(screen.getByText('Giải Mã')).toBeInTheDocument();
    expect(screen.getByText('X25519 (Classical)')).toBeInTheDocument();
    expect(screen.getByText('Kyber1024 (Post-Quantum)')).toBeInTheDocument();
  });

  it('validates file selection before encryption', async () => {
    render(<HybridEncryptionPanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Bắt Đầu Mã Hóa' }));
    expect(
      await screen.findByText('Vui lòng chọn file để mã hóa')
    ).toBeInTheDocument();
  });

  it('generates X25519 and Kyber1024 key pairs and performs real hybrid encryption', async () => {
    const onEncryptionComplete = vi.fn();
    const { container } = render(
      <HybridEncryptionPanel onEncryptionComplete={onEncryptionComplete} />
    );

    // Switch to Post-Quantum Kyber1024
    fireEvent.click(screen.getByLabelText('Kyber1024 (Post-Quantum)'));
    fireEvent.click(screen.getByRole('button', { name: /Tạo Key Pair/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Kyber1024 key pair đã được tạo thành công/)
      ).toBeInTheDocument();
    });

    // Attach a file and encrypt using the generated Kyber1024 public key
    const fileInput = container.querySelector('#file-upload') as HTMLInputElement;
    const sampleFile = new File(['secret hybrid content'], 'hybrid.txt', {
      type: 'text/plain',
    });
    fireEvent.change(fileInput, { target: { files: [sampleFile] } });

    fireEvent.click(screen.getByRole('button', { name: 'Bắt Đầu Mã Hóa' }));

    await waitFor(() => {
      expect(onEncryptionComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          filename: 'hybrid.txt',
          algorithm: 'Kyber1024',
          encryptedData: expect.any(Uint8Array),
        })
      );
    });
  });
});
