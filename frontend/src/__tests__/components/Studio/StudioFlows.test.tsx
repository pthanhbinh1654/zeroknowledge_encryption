import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../../contexts/LanguageContext';
import StudioEncryptPage from '../../../pages/StudioEncryptPage';
import StudioDecryptPage from '../../../pages/StudioDecryptPage';
import StudioKeysBenchmarkPage from '../../../pages/StudioKeysBenchmarkPage';
import { ZeroKnowledgeEncryption, packZkenc } from '../../../crypto';

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: null,
    logout: vi.fn(),
  }),
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <LanguageProvider>{ui}</LanguageProvider>
    </MemoryRouter>
  );
}

describe('Local-First ZK-PQC Studio UI Flows (Zero Login Required)', () => {
  it('encrypts a file locally into a .zkenc v1 container with ML-KEM-1024 + Dilithium3 signature', async () => {
    renderWithProviders(<StudioEncryptPage />);

    // Select a file
    const fileInput = screen.getByTestId('encrypt-file-input');
    const sample = new File(['Post-Quantum Browser Encryption Test'], 'secret.txt', {
      type: 'text/plain',
    });
    fireEvent.change(fileInput, { target: { files: [sample] } });

    // Switch to Post-Quantum Hybrid mode (default ML-KEM-1024)
    fireEvent.click(screen.getByTestId('mode-hybrid'));
    fireEvent.click(screen.getByTestId('generate-kem-btn'));

    await waitFor(() => {
      const pubInput = screen.getByTestId('recipient-pubkey-input') as HTMLTextAreaElement;
      expect(pubInput.value.length).toBeGreaterThan(100);
    });

    // Enable ML-DSA-65 (Dilithium3) detached signature
    fireEvent.click(screen.getByTestId('enable-signing-checkbox'));

    // Encrypt
    fireEvent.click(screen.getByTestId('encrypt-submit-btn'));

    await waitFor(
      () => {
        const resultCard = screen.getByTestId('encrypt-result-card');
        expect(resultCard).toHaveTextContent('secret.txt.zkenc');
        expect(resultCard).toHaveTextContent('KEM: Kyber1024');
        expect(resultCard).toHaveTextContent('Dilithium3');
      },
      { timeout: 15000 }
    );
  });

  it('auto-inspects a .zkenc v1 file and decrypts it locally', async () => {
    const plaintext = new TextEncoder().encode('Hello from .zkenc v1 auto-inspector!');
    const enc = await ZeroKnowledgeEncryption.encrypt(plaintext, {
      algorithm: 'AES-256-GCM',
      password: 'test-vault-password-2026',
      keyDerivation: 'PBKDF2',
    });
    enc.metadata.filename = 'hello.txt';
    const containerBytes = packZkenc(enc.encryptedData, enc.metadata);
    const zkencFile = new File([containerBytes.buffer as ArrayBuffer], 'hello.txt.zkenc', {
      type: 'application/octet-stream',
    });

    renderWithProviders(<StudioDecryptPage />);

    fireEvent.change(screen.getByTestId('decrypt-file-input'), {
      target: { files: [zkencFile] },
    });

    await waitFor(() => {
      const card = screen.getByTestId('decrypt-inspector-card');
      expect(card).toHaveTextContent('zkenc-v1');
      expect(card).toHaveTextContent('hello.txt');
      expect(card).toHaveTextContent('AES-256-GCM');
    });

    fireEvent.change(screen.getByTestId('decrypt-password-input'), {
      target: { value: 'test-vault-password-2026' },
    });
    fireEvent.click(screen.getByTestId('decrypt-submit-btn'));

    await waitFor(
      () => {
        expect(screen.getByTestId('decrypt-result-card')).toHaveTextContent(
          'Integrity & Authenticity Verified'
        );
      },
      { timeout: 10000 }
    );
  });

  it('runs the live Classical vs Post-Quantum benchmark inside the UI', async () => {
    renderWithProviders(<StudioKeysBenchmarkPage />);

    fireEvent.click(screen.getByTestId('run-benchmark-btn'));

    await waitFor(
      () => {
        const results = screen.getByTestId('benchmark-results');
        expect(results).toHaveTextContent('Kyber1024');
        expect(results).toHaveTextContent('Dilithium3');
        expect(results).toHaveTextContent('XChaCha20-Poly1305');
      },
      { timeout: 15000 }
    );
  });
});
