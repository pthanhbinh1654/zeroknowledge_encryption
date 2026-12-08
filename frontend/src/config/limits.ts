import { useEffect, useState } from 'react';
import { apiClient } from '../lib/api';
import { type BilingualMessage, msg } from '../utils/userFeedback';

export interface AdaptiveAppLimits {
  /** Effective upload ceiling for Send Secret, Receive Dropzone, and Self-Hosted Vault */
  serverUploadMb: number;
  serverUploadBytes: number;
  /** Max characters for Send Secret text mode */
  secretTextMaxChars: number;
  /** Standalone .locked.html limits (Base64 embedded in 1 HTML file) */
  offlineHtmlRecommendedMb: number;
  offlineHtmlRecommendedBytes: number;
  offlineHtmlMaxMb: number;
  offlineHtmlMaxBytes: number;
  /** Local-only .zkenc browser encryption ceiling */
  localEncryptMaxMb: number;
  localEncryptMaxBytes: number;
  /** Measured device/server metadata */
  deviceMemoryGb: number;
  jsHeapLimitMb: number | null;
  serverSynced: boolean;
}

const MB = 1024 * 1024;

function detectBrowserCapabilities(): {
  deviceMemoryGb: number;
  jsHeapLimitMb: number | null;
  clientUploadCeilingMb: number;
  offlineMaxMb: number;
  offlineRecMb: number;
  localMaxMb: number;
} {
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : {};
  const perf = typeof performance !== 'undefined' ? (performance as any) : {};

  const deviceMemoryGb =
    typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 ? nav.deviceMemory : 4;
  const jsHeapLimitBytes =
    typeof perf.memory?.jsHeapSizeLimit === 'number' && perf.memory.jsHeapSizeLimit > 0
      ? perf.memory.jsHeapSizeLimit
      : null;
  const jsHeapLimitMb = jsHeapLimitBytes ? Math.round(jsHeapLimitBytes / MB) : null;

  // Browser encryption holds ~3-4x file size in memory; scale safely to real browser ceiling
  if (deviceMemoryGb <= 2 || (jsHeapLimitMb !== null && jsHeapLimitMb < 1024)) {
    return {
      deviceMemoryGb,
      jsHeapLimitMb,
      clientUploadCeilingMb: 100,
      offlineMaxMb: 25,
      offlineRecMb: 15,
      localMaxMb: 250,
    };
  }
  if (deviceMemoryGb <= 4 || (jsHeapLimitMb !== null && jsHeapLimitMb < 2048)) {
    return {
      deviceMemoryGb,
      jsHeapLimitMb,
      clientUploadCeilingMb: 250,
      offlineMaxMb: 50,
      offlineRecMb: 25,
      localMaxMb: 500,
    };
  }
  // High-RAM desktop (>= 8 GB reported & >= 2 GB JS heap)
  const highHeap = jsHeapLimitMb !== null && jsHeapLimitMb >= 3500;
  return {
    deviceMemoryGb,
    jsHeapLimitMb,
    clientUploadCeilingMb: highHeap ? 500 : 350,
    offlineMaxMb: 100,
    offlineRecMb: 50,
    localMaxMb: 1024,
  };
}

function buildLimits(serverMaxUploadMb?: number): AdaptiveAppLimits {
  const cap = detectBrowserCapabilities();
  const effectiveUploadMb =
    typeof serverMaxUploadMb === 'number' && serverMaxUploadMb > 0
      ? Math.max(25, Math.min(cap.clientUploadCeilingMb, serverMaxUploadMb))
      : cap.clientUploadCeilingMb;

  return {
    serverUploadMb: effectiveUploadMb,
    serverUploadBytes: effectiveUploadMb * MB,
    secretTextMaxChars: 500_000,
    offlineHtmlRecommendedMb: cap.offlineRecMb,
    offlineHtmlRecommendedBytes: cap.offlineRecMb * MB,
    offlineHtmlMaxMb: cap.offlineMaxMb,
    offlineHtmlMaxBytes: cap.offlineMaxMb * MB,
    localEncryptMaxMb: cap.localMaxMb,
    localEncryptMaxBytes: cap.localMaxMb * MB,
    deviceMemoryGb: cap.deviceMemoryGb,
    jsHeapLimitMb: cap.jsHeapLimitMb,
    serverSynced: typeof serverMaxUploadMb === 'number',
  };
}

let cachedLimits: AdaptiveAppLimits = buildLimits();
let fetchStarted = false;
const listeners = new Set<(next: AdaptiveAppLimits) => void>();

function ensureServerLimitsSynced(): void {
  if (fetchStarted || typeof window === 'undefined') return;
  fetchStarted = true;
  apiClient
    .get<{ max_upload_mb?: number; max_upload_bytes?: number }>('/limits', { timeout: 5000 })
    .then((res) => {
      const mb =
        typeof res.data?.max_upload_mb === 'number' && res.data.max_upload_mb > 0
          ? res.data.max_upload_mb
          : typeof res.data?.max_upload_bytes === 'number' && res.data.max_upload_bytes > 0
            ? Math.round(res.data.max_upload_bytes / MB)
            : undefined;
      if (mb) {
        cachedLimits = buildLimits(mb);
        listeners.forEach((fn) => fn(cachedLimits));
      }
    })
    .catch(() => {
      // Offline / local-only mode: keep measured browser limits
    });
}

/** Reactive Single Source of Truth for hardware-adaptive limits across all pages. */
export function useAppLimits(): AdaptiveAppLimits {
  const [limits, setLimits] = useState<AdaptiveAppLimits>(() => cachedLimits);

  useEffect(() => {
    listeners.add(setLimits);
    ensureServerLimitsSynced();
    if (cachedLimits !== limits) {
      setLimits(cachedLimits);
    }
    return () => {
      listeners.delete(setLimits);
    };
  }, [limits]);

  return limits;
}

export function formatLimitLabel(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB` : `${mb} MB`;
}

export function formatBytesShort(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(2)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

/**
 * Shared immediate file-selection validator (called inside onChange & onDrop on EVERY page).
 * Rejects oversized selections immediately instead of accepting them into form state.
 */
export function validateFilesAgainstLimit(
  files: File[],
  maxBytes: number,
  maxMb: number
): BilingualMessage | null {
  if (!files || files.length === 0) return null;
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > maxBytes) {
    const pickedLabel = formatBytesShort(totalBytes);
    const limitLabel = formatLimitLabel(maxMb);
    return msg(
      `File is too large (${pickedLabel}). Maximum allowed on this device is ${limitLabel}.`,
      `Tệp quá lớn (${pickedLabel}). Giới hạn tối đa trên máy này là ${limitLabel}.`
    );
  }
  return null;
}

// Legacy static snapshot for non-hook callers
export const APP_LIMITS = {
  get SERVER_UPLOAD_MB() {
    return cachedLimits.serverUploadMb;
  },
  get SERVER_UPLOAD_BYTES() {
    return cachedLimits.serverUploadBytes;
  },
  SECRET_TEXT_MAX_CHARS: 500_000,
  get OFFLINE_HTML_RECOMMENDED_MB() {
    return cachedLimits.offlineHtmlRecommendedMb;
  },
  get OFFLINE_HTML_RECOMMENDED_BYTES() {
    return cachedLimits.offlineHtmlRecommendedBytes;
  },
  get OFFLINE_HTML_MAX_MB() {
    return cachedLimits.offlineHtmlMaxMb;
  },
  get OFFLINE_HTML_MAX_BYTES() {
    return cachedLimits.offlineHtmlMaxBytes;
  },
  get LOCAL_ENCRYPT_MAX_MB() {
    return cachedLimits.localEncryptMaxMb;
  },
  get LOCAL_ENCRYPT_MAX_BYTES() {
    return cachedLimits.localEncryptMaxBytes;
  },
};
