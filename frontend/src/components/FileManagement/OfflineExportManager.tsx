import React, { useState, useCallback } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  DocumentIcon,
  InformationCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';
import JSZip from 'jszip';

import SessionFileManager from '../../utils/sessionFileManager';
import { apiClient } from '../../lib/api';

interface OfflinePackage {
  version: string;
  created_at: string;
  files: Array<{
    id: string;
    filename: string;
    size: number;
    algorithm: string;
    metadata: unknown;
    encrypted_data: string;
  }>;
  signature?: string;
  checksum: string;
}

interface ExportProgress {
  stage: 'preparing' | 'downloading' | 'packaging' | 'complete';
  progress: number;
  message: string;
  currentFile?: string;
}

interface OfflineExportManagerProps {
  selectedFiles: Array<{
    id: string;
    filename: string;
    size: number;
    algorithm: string;
    uploaded_at: string;
  }>;
  onExportComplete?: (packageInfo: {
    filename: string;
    fileCount: number;
    size: number;
    checksum: string;
  }) => void;
  onImportComplete?: (importedFiles: Array<Record<string, unknown>>) => void;
  className?: string;
}

const arrayBufferToBase64 = (buffer: ArrayBuffer | Uint8Array): string => {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const CHUNK_SIZE = 0x8000; // 32 KB chunks to avoid call stack overflow
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE)));
  }
  return btoa(parts.join(''));
};

const base64ToArrayBuffer = (base64: string): ArrayBuffer => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

const calculateSHA256 = async (data: string): Promise<string> => {
  const dataBuffer = new TextEncoder().encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

const triggerBlobDownload = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

const OfflineExportManager: React.FC<OfflineExportManagerProps> = ({
  selectedFiles,
  onExportComplete,
  onImportComplete,
  className = '',
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    stage: 'preparing',
    progress: 0,
    message: 'Sẵn sàng xuất file',
  });
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [selectedImportFile, setSelectedImportFile] = useState<File | null>(null);

  const updateProgress = useCallback(
    (stage: ExportProgress['stage'], progress: number, message: string, currentFile?: string) => {
      setExportProgress({ stage, progress, message, currentFile });
    },
    []
  );

  const handleExportOffline = useCallback(async () => {
    if (selectedFiles.length === 0) {
      toast.error('Vui lòng chọn ít nhất một file để xuất');
      return;
    }

    setIsExporting(true);

    try {
      updateProgress('preparing', 10, 'Đang chuẩn bị xuất file...', 'Khởi tạo package');

      const offlinePackage: OfflinePackage = {
        version: '1.0.0',
        created_at: new Date().toISOString(),
        files: [],
        checksum: '',
      };

      updateProgress('downloading', 20, 'Đang tải file từ Vault...', '');

      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const progressPercent = 20 + (i / selectedFiles.length) * 50;
        updateProgress('downloading', progressPercent, 'Đang tải file...', file.filename);

        try {
          let encryptedBytes: ArrayBuffer | Uint8Array | null = null;
          let fileMeta: unknown = null;

          const cached = await SessionFileManager.getFile(file.id);
          if (cached && cached.encryptedData && cached.encryptedData.byteLength > 0) {
            encryptedBytes = cached.encryptedData;
            fileMeta = cached.metadata;
          } else {
            const response = await apiClient.get<ArrayBuffer>(
              `/encrypted/download/${encodeURIComponent(file.id)}`,
              { responseType: 'arraybuffer' }
            );
            encryptedBytes = new Uint8Array(response.data);
            const rawHeader = response.headers?.['x-file-metadata'];
            fileMeta = typeof rawHeader === 'string' ? JSON.parse(rawHeader) : {};
          }

          if (!encryptedBytes || encryptedBytes.byteLength === 0) continue;

          offlinePackage.files.push({
            id: file.id,
            filename: file.filename,
            size: file.size,
            algorithm: file.algorithm,
            metadata: fileMeta,
            encrypted_data: arrayBufferToBase64(encryptedBytes),
          });
        } catch (error) {
          console.error(`Failed to download file ${file.filename}:`, error);
          toast.error(`Lỗi khi tải file: ${file.filename}`);
        }
      }

      if (offlinePackage.files.length === 0) {
        throw new Error('Không thể tải dữ liệu mã hóa của tệp nào để đóng gói');
      }

      updateProgress('packaging', 80, 'Đang đóng gói file...', 'Tạo package offline');

      const packageJson = JSON.stringify(offlinePackage, null, 2);
      offlinePackage.checksum = await calculateSHA256(packageJson);

      const zip = new JSZip();
      zip.file('package.json', JSON.stringify(offlinePackage, null, 2));

      offlinePackage.files.forEach((file) => {
        const fileData = base64ToArrayBuffer(file.encrypted_data);
        zip.file(`files/${file.id}.enc`, fileData);
        zip.file(`metadata/${file.id}.json`, JSON.stringify(file.metadata, null, 2));
      });

      const readme = [
        '# Zero Knowledge Encrypted Files - Offline Package',
        '',
        `- Version: ${offlinePackage.version}`,
        `- Created: ${offlinePackage.created_at}`,
        `- Files: ${offlinePackage.files.length}`,
        `- Checksum: ${offlinePackage.checksum}`,
        '',
        'This package contains only encrypted ciphertext and metadata. No passwords or keys are included.',
      ].join('\n');
      zip.file('README.md', readme);

      updateProgress('packaging', 95, 'Đang tạo file tải xuống...', 'Hoàn tất package');

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
      const filename = `zero_knowledge_package_${timestamp}.zip`;

      triggerBlobDownload(zipBlob, filename);

      updateProgress('complete', 100, 'Xuất file hoàn tất!', `Đã tạo package: ${filename}`);

      onExportComplete?.({
        filename,
        fileCount: offlinePackage.files.length,
        size: zipBlob.size,
        checksum: offlinePackage.checksum,
      });

      toast.success(`Đã xuất ${offlinePackage.files.length} file thành công!`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Lỗi không xác định';
      toast.error(`Lỗi khi xuất file: ${errorMessage}`);
      updateProgress('preparing', 0, 'Lỗi khi xuất file', errorMessage);
    } finally {
      setIsExporting(false);
    }
  }, [selectedFiles, onExportComplete, updateProgress]);

  const handleImportOffline = useCallback(async () => {
    if (!selectedImportFile) {
      toast.error('Vui lòng chọn file package để import');
      return;
    }

    setIsImporting(true);

    try {
      const zip = new JSZip();
      const zipContent = await zip.loadAsync(selectedImportFile);

      const packageFile = zipContent.file('package.json');
      if (!packageFile) {
        throw new Error('Package không hợp lệ: thiếu package.json');
      }

      const packageJson = await packageFile.async('text');
      const offlinePackage: OfflinePackage = JSON.parse(packageJson);

      const calculatedChecksum = await calculateSHA256(
        JSON.stringify({ ...offlinePackage, checksum: '' }, null, 2)
      );

      if (calculatedChecksum !== offlinePackage.checksum) {
        throw new Error('Package bị hỏng: checksum không khớp');
      }

      const importedFiles = offlinePackage.files.map((file) => ({
        id: file.id,
        filename: file.filename,
        size: file.size,
        algorithm: file.algorithm,
        metadata: file.metadata,
        encrypted_data: file.encrypted_data,
        source: 'offline_import',
      }));

      onImportComplete?.(importedFiles);
      toast.success(`Đã import ${importedFiles.length} file thành công!`);

      setShowImportDialog(false);
      setSelectedImportFile(null);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Lỗi không xác định';
      toast.error(`Lỗi khi import: ${errorMessage}`);
    } finally {
      setIsImporting(false);
    }
  }, [selectedImportFile, onImportComplete]);

  return (
    <div className={`space-y-5 ${className}`}>
      {/* Header */}
      <div className="text-center">
        <ArrowDownTrayIcon className="mx-auto h-10 w-10 text-primary-600 dark:text-primary-400 mb-3" />
        <h2 className="text-xl font-bold text-secondary-900 dark:text-white mb-1">
          Xuất/Nhập File Offline
        </h2>
        <p className="text-sm text-secondary-600 dark:text-secondary-400">
          Tạo package offline để lưu trữ bản mã dự phòng mà không cần internet
        </p>
      </div>

      {/* Export Section */}
      <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 space-y-4">
        <h3 className="text-base font-semibold text-secondary-900 dark:text-white">
          Xuất File Offline
        </h3>

        {selectedFiles.length > 0 ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 p-3.5 space-y-2">
              <div className="text-xs font-semibold text-secondary-700 dark:text-secondary-300">
                File đã chọn ({selectedFiles.length})
              </div>
              <ul className="divide-y divide-secondary-200/70 dark:divide-secondary-800 text-xs">
                {selectedFiles.slice(0, 5).map((file) => (
                  <li key={file.id} className="py-1.5 flex items-center gap-2.5">
                    <DocumentIcon className="h-4 w-4 text-primary-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-medium text-secondary-900 dark:text-white truncate">
                        {file.filename}
                      </div>
                      <div className="text-secondary-500">
                        {formatFileSize(file.size)} • {file.algorithm}
                      </div>
                    </div>
                  </li>
                ))}
                {selectedFiles.length > 5 && (
                  <li className="pt-1.5 text-secondary-500">
                    ... và {selectedFiles.length - 5} file khác
                  </li>
                )}
              </ul>
            </div>

            {isExporting && (
              <div className="rounded-lg border border-secondary-200 dark:border-secondary-800 bg-secondary-50 dark:bg-secondary-950 p-3.5 space-y-2">
                <div className="text-xs font-semibold text-secondary-800 dark:text-secondary-200">
                  {exportProgress.message}
                </div>
                <div className="h-2 w-full rounded-full bg-secondary-200 dark:bg-secondary-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary-600 transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, exportProgress.progress))}%` }}
                  />
                </div>
                {exportProgress.currentFile && (
                  <div className="text-[11px] text-secondary-500">
                    Đang xử lý: {exportProgress.currentFile}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleExportOffline}
              disabled={isExporting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              <ArrowDownTrayIcon className="h-5 w-5" />
              <span>{isExporting ? 'Đang xuất file...' : 'Xuất File Offline'}</span>
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/30 p-3.5 text-xs text-blue-800 dark:text-blue-200">
            Vui lòng chọn file từ danh sách để xuất offline
          </div>
        )}
      </div>

      {/* Import Section */}
      <div className="rounded-xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 space-y-3">
        <h3 className="text-base font-semibold text-secondary-900 dark:text-white">
          Nhập File Offline
        </h3>
        <button
          type="button"
          onClick={() => setShowImportDialog(true)}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-800 dark:text-secondary-200 text-sm font-semibold transition-colors"
        >
          <ArrowUpTrayIcon className="h-5 w-5" />
          <span>Nhập Package Offline</span>
        </button>
      </div>

      {/* Import Dialog */}
      {showImportDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-secondary-200 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-secondary-900 dark:text-white">
                Nhập Package Offline
              </h4>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setShowImportDialog(false)}
                className="p-1 rounded-lg text-secondary-400 hover:text-secondary-700 dark:hover:text-secondary-200"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="w-full cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-secondary-300 dark:border-secondary-700 hover:border-primary-500 text-sm font-medium text-secondary-700 dark:text-secondary-300 transition-colors">
                <ArrowUpTrayIcon className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {selectedImportFile ? selectedImportFile.name : 'Chọn file package (.zip)'}
                </span>
                <input
                  type="file"
                  className="hidden"
                  accept=".zip"
                  onChange={(e) => setSelectedImportFile(e.target.files?.[0] || null)}
                />
              </label>

              {selectedImportFile && (
                <div className="rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/30 p-3 text-xs text-blue-800 dark:text-blue-200 space-y-0.5">
                  <div>File: {selectedImportFile.name}</div>
                  <div>Kích thước: {formatFileSize(selectedImportFile.size)}</div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowImportDialog(false)}
                className="px-3.5 py-2 rounded-lg border border-secondary-300 dark:border-secondary-700 text-xs font-semibold hover:bg-secondary-100 dark:hover:bg-secondary-800"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleImportOffline}
                disabled={!selectedImportFile || isImporting}
                className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {isImporting ? 'Đang nhập...' : 'Nhập File'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Information */}
      <div className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start gap-3 text-xs text-blue-900 dark:text-blue-200">
        <InformationCircleIcon className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold">Về tính năng Offline Export:</div>
          <ul className="space-y-0.5 list-disc pl-4">
            <li>Package chứa file đã mã hóa và metadata cần thiết</li>
            <li>Không chứa password hoặc key - vẫn đảm bảo Zero Knowledge</li>
            <li>Có thể sử dụng offline và upload lại để giải mã</li>
            <li>Bao gồm checksum để đảm bảo tính toàn vẹn</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default OfflineExportManager;
