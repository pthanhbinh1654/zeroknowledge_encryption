import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OfflineExportManager from '../../../components/FileManagement/OfflineExportManager';
import SessionFileManager from '../../../utils/sessionFileManager';
import { toast } from 'react-hot-toast';

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../../../utils/sessionFileManager', () => ({
  default: {
    getFile: vi.fn(),
  },
}));

const mockGetFile = SessionFileManager.getFile as ReturnType<typeof vi.fn>;

describe('OfflineExportManager Component', () => {
  const mockSelectedFiles = [
    {
      id: 'file1',
      filename: 'test1.txt',
      size: 1024,
      algorithm: 'AES-256-GCM',
      uploaded_at: '2024-01-01T00:00:00Z',
    },
    {
      id: 'file2',
      filename: 'test2.pdf',
      size: 2048,
      algorithm: 'XChaCha20-Poly1305',
      uploaded_at: '2024-01-02T00:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-offline-zip');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    mockGetFile.mockResolvedValue({
      id: 'file1',
      filename: 'test1.txt',
      encryptedData: new Uint8Array([1, 2, 3, 4]),
      metadata: { algorithm: 'AES-256-GCM', version: '1.0.0' },
    });
  });

  it('renders selected files and Zero-Knowledge notice', () => {
    render(
      <OfflineExportManager
        selectedFiles={mockSelectedFiles}
        onExportComplete={vi.fn()}
        onImportComplete={vi.fn()}
      />
    );

    expect(screen.getByText('Xuất/Nhập File Offline')).toBeInTheDocument();
    expect(screen.getByText('File đã chọn (2)')).toBeInTheDocument();
    expect(screen.getByText('test1.txt')).toBeInTheDocument();
    expect(screen.getByText('test2.pdf')).toBeInTheDocument();
    expect(
      screen.getByText(/Không chứa password hoặc key - vẫn đảm bảo Zero Knowledge/)
    ).toBeInTheDocument();
  });

  it('shows info message when no files are selected', () => {
    render(<OfflineExportManager selectedFiles={[]} />);
    expect(
      screen.getByText('Vui lòng chọn file từ danh sách để xuất offline')
    ).toBeInTheDocument();
  });

  it('exports offline package ZIP and triggers onExportComplete', async () => {
    const onExportComplete = vi.fn();
    render(
      <OfflineExportManager
        selectedFiles={mockSelectedFiles}
        onExportComplete={onExportComplete}
      />
    );

    const buttons = screen.getAllByRole('button', { name: /Xuất File Offline/i });
    fireEvent.click(buttons[0]);

    await waitFor(() => {
      expect(URL.createObjectURL).toHaveBeenCalled();
      expect(onExportComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          fileCount: 2,
          checksum: expect.any(String),
        })
      );
      expect(toast.success).toHaveBeenCalled();
    });
  });

  it('opens and closes offline package import dialog', async () => {
    render(<OfflineExportManager selectedFiles={mockSelectedFiles} />);

    fireEvent.click(screen.getByRole('button', { name: /Nhập Package Offline/i }));
    expect(screen.getByText('Chọn file package (.zip)')).toBeInTheDocument();

    const confirmBtn = screen.getByRole('button', { name: 'Nhập File' });
    expect(confirmBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Nhập File' })
      ).not.toBeInTheDocument();
    });
  });
});
