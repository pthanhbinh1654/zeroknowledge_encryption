import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Modal from '../../../components/UI/Modal';

describe('Modal UI Component', () => {
  it('renders modal title and children when open and triggers onClose', () => {
    const onClose = vi.fn();
    render(
      <Modal isOpen={true} onClose={onClose} title="Giải mã file">
        <p>Nội dung hộp thoại giải mã</p>
      </Modal>
    );

    expect(screen.getByText('Giải mã file')).toBeInTheDocument();
    expect(screen.getByText('Nội dung hộp thoại giải mã')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng modal' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('does not render modal content when isOpen is false', () => {
    render(
      <Modal isOpen={false} onClose={vi.fn()} title="Giải mã file">
        <p>Hidden</p>
      </Modal>
    );

    expect(screen.queryByText('Giải mã file')).not.toBeInTheDocument();
  });
});
