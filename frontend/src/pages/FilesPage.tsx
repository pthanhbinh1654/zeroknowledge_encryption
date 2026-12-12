import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useForm } from 'react-hook-form';
import {
  MagnifyingGlassIcon,
  FunnelIcon,
  DocumentTextIcon,
  EyeIcon,
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  TrashIcon,
  PencilIcon,
  CalendarIcon,
  CpuChipIcon,
  LockClosedIcon,
  EyeSlashIcon,
  CheckIcon,
  XMarkIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { format, formatDistance } from 'date-fns';
import { vi } from 'date-fns/locale';
import { toast } from 'react-hot-toast';
import { FileService } from '../services/file.service';
import { apiClient } from '../lib/api';
import { ZeroKnowledgeEncryption, packZkenc } from '../crypto';
import SessionFileManager, { SessionFile } from '../utils/sessionFileManager';
import LoadingSpinner from '../components/UI/LoadingSpinner';

import { Modal } from '../components/UI/Modal';
import OfflineExportManager from '../components/FileManagement/OfflineExportManager';
import clsx from 'clsx';

// ==================================================
// INTERFACES - Định nghĩa interfaces
// ==================================================

type FileItem = SessionFile;

interface DecryptModalProps {
  file: SessionFile | null;
  isOpen: boolean;
  onClose: () => void;
  onDecrypt: (
    fileId: string,
    credentials: { password?: string; privateKey?: Uint8Array }
  ) => Promise<{ data: Uint8Array; filename: string }>;
}

// ==================================================
// DECRYPT MODAL COMPONENT - Modal giải mã file
// ==================================================

const DecryptModal: React.FC<DecryptModalProps> = ({ file, isOpen, onClose, onDecrypt }) => {
  const [password, setPassword] = useState('');
  const [privateKeyText, setPrivateKeyText] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [decryptedFile, setDecryptedFile] = useState<{
    data: Uint8Array;
    filename: string;
  } | null>(null);
  const keyFileInputRef = useRef<HTMLInputElement>(null);

  const handleImportKeyFile = async (picked: File | undefined) => {
    if (!picked) return;
    setModalError(null);
    if (picked.size > 256 * 1024) {
      setModalError('Tệp khóa quá lớn (tối đa 256 KB). Vui lòng chọn đúng tệp khóa.');
      if (keyFileInputRef.current) keyFileInputRef.current.value = '';
      return;
    }
    try {
      const txt = (await picked.text()).trim();
      if (!txt) {
        setModalError('Tệp khóa đang trống.');
        return;
      }
      setPrivateKeyText(txt);
    } catch {
      setModalError('Không thể đọc tệp khóa.');
    } finally {
      if (keyFileInputRef.current) keyFileInputRef.current.value = '';
    }
  };

  const isHybrid = Boolean(file?.useKeyWrap || file?.metadata?.useKeyWrap);
  const kemLabel = file?.keyWrapAlgorithm || file?.metadata?.keyWrapAlgorithm || 'Kyber1024 / X25519';

  const handleDecrypt = async () => {
    if (!file) return;

    if (isHybrid) {
      if (!privateKeyText.trim()) {
        setModalError(`Vui lòng dán khóa bí mật ${kemLabel}`);
        return;
      }
    } else if (!password.trim()) {
      setModalError('Vui lòng nhập mật khẩu');
      return;
    }

    try {
      setIsDecrypting(true);
      setModalError(null);
      let result: { data: Uint8Array; filename: string };
      if (isHybrid) {
        const cleaned = privateKeyText
          .replace(/-----BEGIN[^-]+-----/g, '')
          .replace(/-----END[^-]+-----/g, '')
          .replace(/\s+/g, '');
        const privBytes = ZeroKnowledgeEncryption.base64ToArrayBuffer(cleaned);
        result = await onDecrypt(file.id, { privateKey: privBytes });
        setPrivateKeyText('');
      } else {
        result = await onDecrypt(file.id, { password });
        setPassword('');
      }
      // Do NOT auto-download: show verified state and let user click Download explicitly
      setDecryptedFile(result);
    } catch (err: any) {
      const raw = err?.response?.data?.detail || err?.response?.data?.message || err?.message || '';
      const isCryptoFail =
        !raw ||
        err?.name === 'OperationError' ||
        /operationerror|decrypt|authentication tag|invalid tag|invalid key|unwrap|hmac|integrity/i.test(raw);
      setModalError(
        isCryptoFail
          ? isHybrid
            ? `Sai khóa bí mật ${kemLabel} hoặc tệp đã bị thay đổi.`
            : 'Sai mật khẩu giải mã hoặc tệp đã bị thay đổi.'
          : 'Không thể giải mã tệp. Vui lòng thử lại.'
      );
    } finally {
      setIsDecrypting(false);
    }
  };

  const handleClose = () => {
    setPassword('');
    setPrivateKeyText('');
    setShowPassword(false);
    setModalError(null);
    setDecryptedFile(null);
    onClose();
  };

  const canSubmit = isHybrid ? Boolean(privateKeyText.trim()) : Boolean(password.trim());

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Giải mã tệp">
      <div className="space-y-4">
        {/* File Info */}
        <div className="bg-secondary-50 dark:bg-secondary-800 rounded-lg p-4">
          <div className="flex items-center min-w-0">
            <DocumentTextIcon className="h-8 w-8 text-secondary-400 mr-3 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium text-secondary-900 dark:text-white truncate">
                {file?.filename}
              </p>
              <p className="text-xs text-secondary-600 dark:text-secondary-400">
                {file && FileService.formatFileSize(file.size)} • {file?.algorithm}
                {isHybrid ? ` • Hybrid (${kemLabel})` : ' • Password'}
              </p>
            </div>
          </div>
        </div>

        {decryptedFile ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
              <div className="font-semibold text-sm">Đã giải mã &amp; xác minh toàn vẹn</div>
              <div>
                {decryptedFile.filename} · {FileService.formatFileSize(decryptedFile.data.byteLength)}
              </div>
            </div>
            <div className="flex space-x-3">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 py-2 px-4 border border-secondary-300 dark:border-secondary-600 rounded-lg text-secondary-700 dark:text-secondary-300 hover:bg-secondary-50 dark:hover:bg-secondary-700 text-sm font-medium"
              >
                Đóng
              </button>
              <button
                type="button"
                data-testid="vault-download-decrypted-btn"
                onClick={() => FileService.downloadFile(decryptedFile.data, decryptedFile.filename)}
                className="flex-1 py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                Tải tệp gốc
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Credentials Input */}
            <div>
              {isHybrid ? (
                <>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="text-sm font-medium text-secondary-700 dark:text-secondary-300">
                      Khóa bí mật {kemLabel}
                    </label>
                    <input
                      ref={keyFileInputRef}
                      type="file"
                      accept=".key,.pem,.txt,.b64,*/*"
                      className="hidden"
                      onChange={(e) => handleImportKeyFile(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      onClick={() => keyFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300 hover:bg-primary-100 dark:hover:bg-primary-900/60 text-xs font-semibold"
                    >
                      <ArrowUpTrayIcon className="h-3.5 w-3.5" />
                      Nhập tệp khóa
                    </button>
                  </div>
                  <textarea
                    data-testid="vault-decrypt-privkey-input"
                    rows={4}
                    value={privateKeyText}
                    onChange={(e) => {
                      setPrivateKeyText(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    className="w-full p-3 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white text-xs font-mono focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    placeholder={`Dán khóa bí mật ${kemLabel} hoặc bấm "Nhập tệp khóa" ở trên...`}
                    autoFocus
                  />
                </>
              ) : (
                <>
                  <label className="block text-sm font-medium text-secondary-700 dark:text-secondary-300 mb-2">
                    Nhập mật khẩu giải mã
                  </label>
                  <div className="relative">
                    <LockClosedIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-secondary-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (modalError) setModalError(null);
                      }}
                      onKeyPress={(e) => e.key === 'Enter' && handleDecrypt()}
                      className="w-full pl-10 pr-10 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      placeholder="Nhập mật khẩu mã hóa file"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-secondary-400 hover:text-secondary-600 dark:hover:text-secondary-300"
                    >
                      {showPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                    </button>
                  </div>
                </>
              )}
              {modalError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                  {modalError}
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="flex space-x-3 pt-2">
              <button
                onClick={handleClose}
                className="flex-1 py-2 px-4 border border-secondary-300 dark:border-secondary-600 rounded-lg text-secondary-700 dark:text-secondary-300 hover:bg-secondary-50 dark:hover:bg-secondary-700 transition-colors duration-200 text-sm font-medium"
              >
                Hủy
              </button>
              <button
                data-testid="vault-decrypt-submit-btn"
                onClick={handleDecrypt}
                disabled={!canSubmit || isDecrypting}
                className={clsx(
                  'flex-1 py-2 px-4 rounded-lg text-white text-sm font-semibold transition-all duration-200',
                  !canSubmit || isDecrypting
                    ? 'bg-secondary-400 cursor-not-allowed'
                    : 'bg-primary-600 hover:bg-primary-700'
                )}
              >
                {isDecrypting ? (
                  <div className="flex items-center justify-center">
                    <LoadingSpinner size="small" color="white" className="mr-2" />
                    Đang giải mã...
                  </div>
                ) : (
                  'Giải mã'
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

// ==================================================
// FILES PAGE COMPONENT - Trang quản lý file
// ==================================================

/**
 * FilesPage Component - Trang quản lý file đã mã hóa
 * 
 * Features:
 * 1. File list với pagination
 * 2. Search và filter
 * 3. File decryption modal
 * 4. File operations (rename, delete)
 * 5. Bulk operations
 * 6. File statistics
 */
const FilesPage: React.FC = () => {
  // ==================================================
  // STATE MANAGEMENT - Quản lý state
  // ==================================================

  const [files, setFiles] = useState<SessionFile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAlgorithm, setSelectedAlgorithm] = useState('');
  const [availableAlgorithms, setAvailableAlgorithms] = useState<string[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalFiles, setTotalFiles] = useState(0);

  // Modals
  const [decryptModal, setDecryptModal] = useState<{
    isOpen: boolean;
    file: SessionFile | null;
  }>({ isOpen: false, file: null });

  const [deleteConfirm, setDeleteConfirm] = useState<
    | { mode: 'single'; fileId: string; filename: string }
    | { mode: 'bulk'; count: number }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);
  
  const [editingFile, setEditingFile] = useState<{
    id: string;
    newName: string;
  } | null>(null);

  const [showOfflineExport, setShowOfflineExport] = useState(false);

  // Form for search and filter
  const { register: registerFilter, handleSubmit: handleFilterSubmit } = useForm({
    defaultValues: {
      search: '',
      algorithm: '',
    },
  });

  // ==================================================
  // DATA FETCHING - Lấy dữ liệu
  // ==================================================

  const fetchFiles = useCallback(async (page: number = 1, search?: string, algorithm?: string) => {
    try {
      setIsLoading(true);
      setFetchError(null);

      // Use async session file manager to load from Vault API + session (surface backend errors!)
      const allFiles = await SessionFileManager.getFiles({ throwOnServerError: true });
      const result = SessionFileManager.getFilesWithPaginationFromArray(allFiles, page, 10, search, algorithm);

      setFiles(result.files);
      setCurrentPage(result.currentPage);
      setTotalPages(result.totalPages);
      setTotalFiles(result.total);
    } catch (error: any) {
      console.error('Failed to fetch session files:', error);
      const errMsg = error?.response?.data?.detail || error?.message || 'Không thể kết nối máy chủ Kho Vault';
      setFetchError(errMsg);
      setFiles([]);
      setTotalFiles(0);
      setTotalPages(1);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchAvailableAlgorithms = useCallback(async () => {
    try {
      const algorithms = await FileService.getAvailableAlgorithms();
      setAvailableAlgorithms(algorithms);
    } catch (error: any) {
      console.error('Failed to fetch algorithms:', error);
      
      // Fallback algorithms when API is not available
      const fallbackAlgorithms = ['AES-256-GCM', 'ChaCha20-Poly1305', 'AES-256-CBC'];
      setAvailableAlgorithms(fallbackAlgorithms);
    }
  }, []);

  useEffect(() => {
    fetchFiles();
    fetchAvailableAlgorithms();
  }, [fetchFiles, fetchAvailableAlgorithms]);

  // ==================================================
  // EVENT HANDLERS - Xử lý events
  // ==================================================

  const handleSearch = (data: any) => {
    setSearchQuery(data.search);
    setSelectedAlgorithm(data.algorithm);
    fetchFiles(1, data.search, data.algorithm);
  };

  const handleDecryptFile = async (
    fileId: string,
    credentials: { password?: string; privateKey?: Uint8Array }
  ): Promise<{ data: Uint8Array; filename: string }> => {
    const result = await FileService.downloadAndDecryptFile(fileId, credentials);
    return { data: result.data, filename: result.filename };
  };

  const handleDownloadEncryptedFile = async (fileId: string) => {
    try {
      const target = files.find((f) => f.id === fileId);
      if (target && target.encryptedData && target.encryptedData.byteLength > 0 && target.metadata?.iv) {
        const container = packZkenc(target.encryptedData, target.metadata);
        const outName = target.filename.endsWith('.zkenc')
          ? target.filename
          : `${target.filename}.zkenc`;
        FileService.downloadFile(container, outName);
      } else {
        const res = await apiClient.get<ArrayBuffer>(`/encrypted/download/${fileId}`, {
          responseType: 'arraybuffer',
        });
        const ciphertext = new Uint8Array(res.data);
        const rawMetaHeader = res.headers?.['x-file-metadata'];
        const baseName = target?.filename || 'encrypted_file';
        if (rawMetaHeader) {
          const serverMeta = JSON.parse(rawMetaHeader);
          const zkMeta = {
            fileId,
            filename: serverMeta.filename || baseName,
            originalSize: serverMeta.original_size || ciphertext.byteLength,
            encryptedSize: ciphertext.byteLength,
            algorithm: serverMeta.encryption_algorithm || 'AES-256-GCM',
            keyDerivation: serverMeta.key_derivation_function || 'Argon2id',
            salt: serverMeta.salt || '',
            iv: serverMeta.nonce || serverMeta.iv || '',
            authTag: serverMeta.tag || serverMeta.auth_tag || '',
            signature: serverMeta.signature || undefined,
            signatureAlgorithm: serverMeta.signature_algorithm || undefined,
            publicKeyId: serverMeta.public_key_signature || undefined,
            checksum: serverMeta.file_hash || serverMeta.checksum || '',
            timestamp: Date.now(),
            useKeyWrap: Boolean(serverMeta.use_key_wrap || serverMeta.wrapped_key),
            keyWrapAlgorithm: serverMeta.key_wrap_algorithm || undefined,
            wrappedKey: serverMeta.wrapped_key || undefined,
            version: '1.0.0',
          };
          const container = packZkenc(ciphertext, zkMeta);
          const outName = zkMeta.filename.endsWith('.zkenc')
            ? zkMeta.filename
            : `${zkMeta.filename}.zkenc`;
          FileService.downloadFile(container, outName);
        } else {
          FileService.downloadFile(ciphertext, `${baseName}.zkenc`);
        }
      }
      toast.success('Đã tải xuống tệp .zkenc (có thể mở lại bằng Giải mã & Kiểm tra)');
    } catch (error: any) {
      toast.error(`Lỗi tải file: ${error.response?.data?.detail || error.message}`);
    }
  };

  const handleDeleteFile = (fileId: string) => {
    const target = files.find((f) => f.id === fileId);
    setDeleteConfirm({
      mode: 'single',
      fileId,
      filename: target?.filename || fileId,
    });
  };

  const executeConfirmDelete = async () => {
    if (!deleteConfirm) return;
    setIsDeleting(true);
    try {
      if (deleteConfirm.mode === 'single') {
        const { fileId } = deleteConfirm;
        try {
          await FileService.deleteEncryptedFile(fileId);
        } catch (apiErr: any) {
          // Ignore 404 for session-only files that were never uploaded to backend
          if (apiErr?.response?.status !== 404) {
            throw apiErr;
          }
        }
        await SessionFileManager.removeFile(fileId);
        toast.success('File đã được xóa thành công');
      } else {
        const ids = Array.from(selectedFiles);
        await FileService.deleteMultipleUserFiles(ids);
        for (const id of ids) {
          await SessionFileManager.removeFile(id);
        }
        toast.success(`Đã xóa ${ids.length} file thành công`);
        setSelectedFiles(new Set());
      }
      setDeleteConfirm(null);
      fetchFiles(currentPage, searchQuery, selectedAlgorithm);
    } catch (error: any) {
      toast.error(`Lỗi xóa file: ${error.response?.data?.detail || error.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRenameFile = async (fileId: string, newName: string) => {
    try {
      await FileService.updateUserFile(fileId, { filename: newName });
      toast.success('Đổi tên file thành công');
      setEditingFile(null);
      fetchFiles(currentPage, searchQuery, selectedAlgorithm);
    } catch (error: any) {
      toast.error(`Lỗi đổi tên file: ${error.response?.data?.detail || error.message}`);
    }
  };

  const handleBulkDelete = () => {
    if (selectedFiles.size === 0) return;
    setDeleteConfirm({ mode: 'bulk', count: selectedFiles.size });
  };

  const toggleFileSelection = (fileId: string) => {
    const newSelection = new Set(selectedFiles);
    if (newSelection.has(fileId)) {
      newSelection.delete(fileId);
    } else {
      newSelection.add(fileId);
    }
    setSelectedFiles(newSelection);
  };

  const selectAllFiles = () => {
    if (selectedFiles.size === files.length) {
      setSelectedFiles(new Set());
    } else {
      setSelectedFiles(new Set(files.map(f => f.id)));
    }
  };

  // ==================================================
  // RENDER HELPERS - Các hàm render helper
  // ==================================================

  const renderFileRow = (file: FileItem) => {
    const isSelected = selectedFiles.has(file.id);
    const isEditing = editingFile?.id === file.id;

    return (
      <tr key={file.id} className={clsx(
        'hover:bg-secondary-50 dark:hover:bg-secondary-700 transition-colors duration-200',
        isSelected && 'bg-primary-50 dark:bg-primary-900/20'
      )}>
        {/* Checkbox */}
        <td className="px-4 py-3.5 whitespace-nowrap">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => toggleFileSelection(file.id)}
            className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-secondary-300 dark:border-secondary-600 rounded"
          />
        </td>

        {/* File Info */}
        <td className="px-4 py-3.5">
          <div className="flex items-center min-w-0">
            <DocumentTextIcon className="h-7 w-7 text-secondary-400 mr-3 shrink-0" />
            <div className="min-w-0 max-w-[240px] lg:max-w-[340px]">
              {isEditing ? (
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={editingFile.newName}
                    onChange={(e) => setEditingFile({ ...editingFile, newName: e.target.value })}
                    className="text-sm font-medium text-secondary-900 dark:text-white bg-transparent border-b border-primary-500 focus:outline-none w-full"
                    onKeyPress={(e) => {
                      if (e.key === 'Enter') {
                        handleRenameFile(file.id, editingFile.newName);
                      }
                      if (e.key === 'Escape') {
                        setEditingFile(null);
                      }
                    }}
                    autoFocus
                  />
                  <button
                    onClick={() => handleRenameFile(file.id, editingFile.newName)}
                    className="text-success-600 hover:text-success-700"
                  >
                    <CheckIcon className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setEditingFile(null)}
                    className="text-danger-600 hover:text-danger-700"
                  >
                    <XMarkIcon className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <p className="text-sm font-medium text-secondary-900 dark:text-white truncate" title={file.filename}>
                  {file.filename}
                </p>
              )}
              <p className="text-xs text-secondary-600 dark:text-secondary-400 truncate">
                {FileService.formatFileSize(file.size)} • {file.mode} • {file.type}
              </p>
            </div>
          </div>
        </td>

        {/* Algorithm */}
        <td className="px-4 py-3.5 whitespace-nowrap">
          <div className="flex items-center">
            <CpuChipIcon className="h-4 w-4 text-secondary-400 mr-2 shrink-0" />
            <span className="text-sm text-secondary-900 dark:text-white">
              {file.algorithm}
            </span>
          </div>
        </td>

        {/* Date */}
        <td className="px-4 py-3.5 whitespace-nowrap text-sm text-secondary-600 dark:text-secondary-400">
          <div className="flex items-center">
            <CalendarIcon className="h-4 w-4 mr-2 shrink-0" />
            <div>
              <p>{format(new Date(file.timestamp), 'dd/MM/yyyy', { locale: vi })}</p>
              <p className="text-xs">
                {formatDistance(new Date(file.timestamp), new Date(), { addSuffix: true, locale: vi })}
              </p>
            </div>
          </div>
        </td>

        {/* Actions */}
        <td className="px-4 py-3.5 whitespace-nowrap text-right text-sm font-medium">
          <div className="flex items-center justify-end space-x-2">
            <button
              onClick={() => handleDownloadEncryptedFile(file.id)}
              className="text-success-600 hover:text-success-900 dark:text-success-400 dark:hover:text-success-300"
              title="Tải xuống file đã mã hóa"
            >
              <ArrowDownTrayIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => setDecryptModal({ isOpen: true, file })}
              className="text-primary-600 hover:text-primary-900 dark:text-primary-400 dark:hover:text-primary-300"
              title="Giải mã và tải xuống"
            >
              <EyeIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => setEditingFile({ id: file.id, newName: file.filename })}
              className="text-secondary-600 hover:text-secondary-900 dark:text-secondary-400 dark:hover:text-secondary-300"
              title="Đổi tên file"
            >
              <PencilIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => handleDeleteFile(file.id)}
              className="text-danger-600 hover:text-danger-900 dark:text-danger-400 dark:hover:text-danger-300"
              title="Xóa file"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const renderPagination = () => {
    const pages = [];
    const maxVisible = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisible / 2));
    const endPage = Math.min(totalPages, startPage + maxVisible - 1);

    if (endPage - startPage + 1 < maxVisible) {
      startPage = Math.max(1, endPage - maxVisible + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
      pages.push(
        <button
          key={i}
          onClick={() => fetchFiles(i, searchQuery, selectedAlgorithm)}
          className={clsx(
            'px-3 py-2 text-sm font-medium rounded-lg transition-colors duration-200',
            i === currentPage
              ? 'bg-primary-600 text-white'
              : 'text-secondary-700 dark:text-secondary-300 hover:bg-secondary-100 dark:hover:bg-secondary-700'
          )}
        >
          {i}
        </button>
      );
    }

    return (
      <div className="flex items-center justify-between px-6 py-3 border-t border-secondary-200 dark:border-secondary-700">
        <div className="text-sm text-secondary-600 dark:text-secondary-400">
          Hiển thị {files.length} / {totalFiles} file
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => fetchFiles(currentPage - 1, searchQuery, selectedAlgorithm)}
            disabled={currentPage === 1}
            className="px-3 py-2 text-sm font-medium text-secondary-700 dark:text-secondary-300 bg-white dark:bg-secondary-800 border border-secondary-300 dark:border-secondary-600 rounded-lg hover:bg-secondary-50 dark:hover:bg-secondary-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Trước
          </button>
          {pages}
          <button
            onClick={() => fetchFiles(currentPage + 1, searchQuery, selectedAlgorithm)}
            disabled={currentPage === totalPages}
            className="px-3 py-2 text-sm font-medium text-secondary-700 dark:text-secondary-300 bg-white dark:bg-secondary-800 border border-secondary-300 dark:border-secondary-600 rounded-lg hover:bg-secondary-50 dark:hover:bg-secondary-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Sau
          </button>
        </div>
      </div>
    );
  };

  // ==================================================
  // MAIN RENDER - Render chính
  // ==================================================

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-gradient-to-r from-primary-600 to-primary-700 rounded-lg p-4 text-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-4 sm:space-y-0">
          <div className="flex items-center">
            <DocumentTextIcon className="h-8 w-8 mr-3" />
            <div>
              <h1 className="text-2xl font-bold">File của tôi</h1>
              <p className="text-primary-100 mt-1">
                Quản lý file đã mã hóa ({totalFiles} file)
              </p>
            </div>
          </div>
          
          {selectedFiles.size > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center space-y-2 sm:space-y-0 sm:space-x-3">
              <span className="text-primary-100 text-sm sm:text-base">
                {selectedFiles.size} file đã chọn
              </span>
              <div className="flex flex-col sm:flex-row space-y-2 sm:space-y-0 sm:space-x-3">
                <button
                  onClick={() => setShowOfflineExport(true)}
                  className="px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg font-medium transition-colors duration-200 flex items-center justify-center space-x-2"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  <span>Xuất Offline</span>
                </button>
                <button
                  onClick={handleBulkDelete}
                  className="px-4 py-2 bg-danger-600 hover:bg-danger-700 rounded-lg font-medium transition-colors duration-200"
                >
                  Xóa đã chọn
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Search and Filter */}
      <div className="bg-white dark:bg-secondary-800 rounded-lg p-4 border border-secondary-200 dark:border-secondary-700">
        <form onSubmit={handleFilterSubmit(handleSearch)} className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-secondary-400" />
              <input
                {...registerFilter('search')}
                type="text"
                placeholder="Tìm kiếm file..."
                className="block w-full pl-10 pr-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white placeholder-secondary-500 dark:placeholder-secondary-400 focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>
          
          <div className="sm:w-52">
            <div className="relative">
              <FunnelIcon className="pointer-events-none absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-secondary-400" />
              <select
                {...registerFilter('algorithm')}
                className="block w-full pl-9 pr-3 py-2 border border-secondary-300 dark:border-secondary-600 rounded-lg bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              >
                <option value="">Tất cả thuật toán</option>
                {availableAlgorithms.map((algo) => (
                  <option key={algo} value={algo}>{algo}</option>
                ))}
              </select>
            </div>
          </div>
          
          <div className="flex space-x-2">
            <button
              type="submit"
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium transition-colors duration-200"
            >
              Tìm kiếm
            </button>
            <button
              type="button"
              onClick={() => fetchFiles(currentPage, searchQuery, selectedAlgorithm)}
              className="px-4 py-2 bg-secondary-600 hover:bg-secondary-700 text-white rounded-lg font-medium transition-colors duration-200 flex items-center space-x-2"
              title="Làm mới danh sách file"
            >
              <ArrowPathIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>
        </form>
      </div>

      {/* Files Table */}
      <div className="bg-white dark:bg-secondary-800 rounded-lg border border-secondary-200 dark:border-secondary-700 overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="large" />
            <span className="ml-3 text-secondary-600 dark:text-secondary-400">
              Đang tải danh sách file...
            </span>
          </div>
        ) : fetchError ? (
          <div role="alert" className="text-center py-12 px-4 space-y-3">
            <ExclamationTriangleIcon className="h-12 w-12 text-red-500 mx-auto" />
            <p className="text-red-600 dark:text-red-400 text-base font-medium">
              Không thể tải danh sách tệp trong Kho Vault
            </p>
            <p className="text-secondary-500 dark:text-secondary-400 text-sm max-w-md mx-auto">
              {fetchError}
            </p>
            <button
              type="button"
              onClick={() => fetchFiles(currentPage, searchQuery, selectedAlgorithm)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold transition-colors"
            >
              <ArrowPathIcon className="h-4 w-4" />
              Thử lại
            </button>
          </div>
        ) : files.length === 0 ? (
          <div className="text-center py-12 px-4">
            <DocumentTextIcon className="h-12 w-12 text-secondary-400 mx-auto mb-4" />
            <p className="text-secondary-600 dark:text-secondary-400 text-base font-medium">
              {searchQuery || selectedAlgorithm ? 'Không tìm thấy file nào' : 'Chưa có file nào trong Kho Vault'}
            </p>
            <p className="text-secondary-500 text-sm mt-1.5">
              {searchQuery || selectedAlgorithm
                ? 'Thử thay đổi bộ lọc tìm kiếm'
                : 'Vào Phòng Lab → Mã hóa (.zkenc v1) rồi bấm "Lưu bản mã lên Self-Hosted Vault" để lưu tệp tại đây.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-secondary-200 dark:divide-secondary-700">
              {files.map((file) => (
                <div key={file.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedFiles.has(file.id)}
                        onChange={() => toggleFileSelection(file.id)}
                        className="mt-1 h-4 w-4 text-primary-600 rounded border-secondary-300"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-secondary-900 dark:text-white truncate">
                          {file.filename}
                        </p>
                        <p className="text-xs text-secondary-500 dark:text-secondary-400">
                          {FileService.formatFileSize(file.size)} · {file.algorithm}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
                    <span className="text-xs text-secondary-500">
                      {format(new Date(file.timestamp), 'dd/MM/yyyy', { locale: vi })}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleDownloadEncryptedFile(file.id)}
                        className="text-xs font-medium text-success-600 hover:underline"
                      >
                        Tải mã hóa
                      </button>
                      <button
                        onClick={() => setDecryptModal({ isOpen: true, file })}
                        className="text-xs font-medium text-primary-600 hover:underline"
                      >
                        Giải mã
                      </button>
                      <button
                        onClick={() => handleDeleteFile(file.id)}
                        className="text-xs font-medium text-danger-600 hover:underline"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-secondary-200 dark:divide-secondary-700">
                <thead className="bg-secondary-50 dark:bg-secondary-900">
                  <tr>
                    <th className="px-4 py-3 text-left">
                      <input
                        type="checkbox"
                        checked={selectedFiles.size === files.length && files.length > 0}
                        onChange={selectAllFiles}
                        className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-secondary-300 dark:border-secondary-600 rounded"
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary-500 dark:text-secondary-400 uppercase tracking-wider">
                      File
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary-500 dark:text-secondary-400 uppercase tracking-wider">
                      Thuật toán
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary-500 dark:text-secondary-400 uppercase tracking-wider">
                      Ngày tạo
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-secondary-500 dark:text-secondary-400 uppercase tracking-wider">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-secondary-800 divide-y divide-secondary-200 dark:divide-secondary-700">
                  {files.map(renderFileRow)}
                </tbody>
              </table>
            </div>
            {renderPagination()}
          </>
        )}
      </div>

      {/* Offline Export Modal */}
      {showOfflineExport && (
        <Modal
          isOpen={showOfflineExport}
          onClose={() => setShowOfflineExport(false)}
          title="Xuất File Offline"
          size="large"
        >
          <OfflineExportManager
            selectedFiles={Array.from(selectedFiles).map(fileId => {
              const file = files.find(f => f.id === fileId);
              return file ? {
                id: file.id,
                filename: file.filename,
                size: file.size,
                algorithm: file.algorithm,
                uploaded_at: file.timestamp
              } : null;
            }).filter(Boolean) as any[]}
            onExportComplete={(packageInfo) => {
              toast.success(`Đã xuất ${packageInfo.fileCount} file thành công!`);
              setShowOfflineExport(false);
            }}
            onImportComplete={(importedFiles) => {
              toast.success(`Đã nhập ${importedFiles.length} file thành công!`);
              // Refresh file list
              fetchFiles(currentPage, searchQuery, selectedAlgorithm);
              setShowOfflineExport(false);
            }}
          />
        </Modal>
      )}

      {/* Decrypt Modal */}
      <DecryptModal
        file={decryptModal.file}
        isOpen={decryptModal.isOpen}
        onClose={() => setDecryptModal({ isOpen: false, file: null })}
        onDecrypt={handleDecryptFile}
      />

      {/* Accessible Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteConfirm)}
        onClose={() => {
          if (!isDeleting) setDeleteConfirm(null);
        }}
        title="Xác nhận xóa tệp"
        size="small"
      >
        <div data-testid="confirm-delete-modal" className="space-y-4">
          <p className="text-sm text-secondary-600 dark:text-secondary-300">
            {deleteConfirm?.mode === 'bulk'
              ? `Bạn có chắc chắn muốn xóa vĩnh viễn ${deleteConfirm.count} tệp đã chọn khỏi Kho Vault? Hành động này không thể hoàn tác.`
              : `Bạn có chắc chắn muốn xóa vĩnh viễn tệp "${deleteConfirm?.filename || ''}" khỏi Kho Vault? Hành động này không thể hoàn tác.`}
          </p>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setDeleteConfirm(null)}
              className="px-4 py-2 rounded-lg border border-secondary-300 dark:border-secondary-600 text-sm font-medium text-secondary-700 dark:text-secondary-200 hover:bg-secondary-100 dark:hover:bg-secondary-700 disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="button"
              data-testid="confirm-delete-btn"
              disabled={isDeleting}
              onClick={executeConfirmDelete}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {isDeleting ? 'Đang xóa...' : 'Xác nhận xóa'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default FilesPage; 
