/**
 * Vitest Setup File
 * =================
 * Provides Node.js native WebCrypto (crypto.subtle + CSPRNG), spec-compliant
 * File/Blob (including .arrayBuffer() & .slice() missing on jsdom's File/Blob),
 * @testing-library/jest-dom matchers, and jsdom URL polyfills.
 */

import '@testing-library/jest-dom/vitest';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { vi } from 'vitest';

Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
  writable: true,
});

// jsdom's legacy File/Blob lacks .arrayBuffer(); restore Node's WHATWG File/Blob
globalThis.Blob = NodeBlob as unknown as typeof Blob;
globalThis.File = NodeFile as unknown as typeof File;
if (typeof window !== 'undefined') {
  window.Blob = NodeBlob as unknown as typeof Blob;
  window.File = NodeFile as unknown as typeof File;
}

if (typeof globalThis.URL !== 'undefined') {
  if (!globalThis.URL.createObjectURL) {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-object-url');
  }
  if (!globalThis.URL.revokeObjectURL) {
    globalThis.URL.revokeObjectURL = vi.fn();
  }
}

// Prevent jsdom "Not implemented: navigation" noise on programmatic blob downloads
if (typeof HTMLAnchorElement !== 'undefined') {
  const originalAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.href && this.href.startsWith('blob:')) {
      return;
    }
    return originalAnchorClick.call(this);
  };
}
