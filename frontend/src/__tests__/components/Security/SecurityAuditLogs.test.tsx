import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SecurityAuditLogs from '../../../components/Security/SecurityAuditLogs';
import ApiClient from '../../../lib/api';
import { toast } from 'react-hot-toast';

vi.mock('../../../lib/api', () => ({
  default: {
    get: vi.fn(),
  },
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockGet = ApiClient.get as ReturnType<typeof vi.fn>;

describe('SecurityAuditLogs Component', () => {
  const mockSecurityEvents = [
    {
      id: '1',
      event_type: 'login',
      user_id: 'user1',
      username: 'testuser',
      ip_address: '192.168.1.1',
      user_agent: 'Mozilla/5.0',
      timestamp: '2024-01-01T10:00:00Z',
      details: { success: true },
      severity: 'low',
      status: 'success',
    },
    {
      id: '2',
      event_type: 'failed_login',
      user_id: 'user1',
      username: 'testuser2',
      ip_address: '192.168.1.2',
      user_agent: 'Mozilla/5.0',
      timestamp: '2024-01-01T11:00:00Z',
      details: { reason: 'invalid_password' },
      severity: 'medium',
      status: 'failed',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockResolvedValue({
      data: {
        events: mockSecurityEvents,
        total: mockSecurityEvents.length,
      },
    });
  });

  it('renders security audit logs and loads events', async () => {
    render(<SecurityAuditLogs />);

    expect(screen.getByText('Security Audit Logs')).toBeInTheDocument();

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringContaining('/security/audit-logs')
      );
      expect(screen.getByText('testuser')).toBeInTheDocument();
      expect(screen.getByText('Đăng nhập')).toBeInTheDocument();
      expect(screen.getByText('Đăng nhập thất bại')).toBeInTheDocument();
    });
  });

  it('applies search filter and refetches', async () => {
    render(<SecurityAuditLogs />);

    await waitFor(() => {
      expect(screen.getByText('testuser')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('IP, username, event...');
    fireEvent.change(searchInput, { target: { value: '192.168.1.2' } });
    fireEvent.click(screen.getByText('Áp dụng bộ lọc'));

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringContaining('search=192.168.1.2')
      );
    });
  });

  it('opens and closes event detail dialog', async () => {
    render(<SecurityAuditLogs />);

    await waitFor(() => {
      expect(screen.getAllByText('Chi tiết').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('Chi tiết')[0]);
    expect(screen.getByText('Chi tiết sự kiện bảo mật')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Đóng'));
    await waitFor(() => {
      expect(
        screen.queryByText('Chi tiết sự kiện bảo mật')
      ).not.toBeInTheDocument();
    });
  });

  it('exports CSV logs successfully', async () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    render(<SecurityAuditLogs />);

    await waitFor(() => {
      expect(screen.getByText('testuser')).toBeInTheDocument();
    });

    mockGet.mockResolvedValueOnce({ data: new Blob(['col1,col2\n1,2']) });
    fireEvent.click(screen.getByText('Xuất CSV'));

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringContaining('/security/audit-logs/export'),
        expect.objectContaining({ responseType: 'blob' })
      );
      expect(clickSpy).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith(
        'Đã xuất audit logs thành công'
      );
    });

    clickSpy.mockRestore();
  });

  it('shows empty state and handles API error gracefully', async () => {
    mockGet.mockResolvedValueOnce({ data: { events: [], total: 0 } });
    const { unmount } = render(<SecurityAuditLogs />);

    await waitFor(() => {
      expect(screen.getByText('Không có sự kiện nào')).toBeInTheDocument();
    });

    unmount();
    mockGet.mockRejectedValueOnce(new Error('API Error'));
    render(<SecurityAuditLogs />);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Lỗi khi tải audit logs');
    });
  });
});
