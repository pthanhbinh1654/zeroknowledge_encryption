import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils';

export const storage = {
  get: <T = unknown>(key: string): T | null => {
    try {
      const item = localStorage.getItem(key);
      return item ? (JSON.parse(item) as T) : null;
    } catch {
      return null;
    }
  },

  set: (key: string, value: unknown): void => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota exceeded
    }
  },

  remove: (key: string): void => {
    localStorage.removeItem(key);
  },
};

interface WorkStateEntry {
  timestamp: number;
  [key: string]: unknown;
}

export interface UserPreferences {
  theme: string;
  language: string;
  sidebarCollapsed: boolean;
  defaultAlgorithm: string;
  [key: string]: unknown;
}

export const statePersistence = {
  saveWorkState: (tabName: string, state: Record<string, unknown>): void => {
    const workStates = storage.get<Record<string, WorkStateEntry>>('workStates') || {};
    workStates[tabName] = {
      ...state,
      timestamp: Date.now(),
    };
    storage.set('workStates', workStates);
  },

  restoreWorkState: <T = Record<string, any>>(tabName: string): (WorkStateEntry & T) | null => {
    const workStates = storage.get<Record<string, WorkStateEntry & T>>('workStates') || {};
    const state = workStates[tabName];

    if (state && Date.now() - state.timestamp < 3600000) {
      return state;
    }
    return null;
  },

  clearOldStates: (): void => {
    const workStates = storage.get<Record<string, WorkStateEntry>>('workStates') || {};
    const now = Date.now();
    const filtered = Object.fromEntries(
      Object.entries(workStates).filter(
        (entry) => now - entry[1].timestamp < 3600000
      )
    );
    storage.set('workStates', filtered);
  },

  savePreferences: (preferences: UserPreferences): void => {
    storage.set('userPreferences', preferences);
  },

  getPreferences: (): UserPreferences => {
    return (
      storage.get<UserPreferences>('userPreferences') || {
        theme: 'dark',
        language: 'vi',
        sidebarCollapsed: false,
        defaultAlgorithm: 'AES-256-GCM',
      }
    );
  },
};

export const sessionStorage = {
  get: <T = unknown>(key: string): T | null => {
    try {
      const item = window.sessionStorage.getItem(key);
      return item ? (JSON.parse(item) as T) : null;
    } catch {
      return null;
    }
  },

  set: (key: string, value: unknown): void => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota exceeded
    }
  },

  remove: (key: string): void => {
    window.sessionStorage.removeItem(key);
  },

  clear: (): void => {
    window.sessionStorage.clear();
  },
};

export const secureStorage = {
  setSecure: (key: string, value: unknown, password: string): void => {
    try {
      const salt = randomBytes(16);
      const nonce = randomBytes(24);
      const derivedKey = pbkdf2(sha256, new TextEncoder().encode(password), salt, {
        c: 50000,
        dkLen: 32,
      });
      const plaintext = new TextEncoder().encode(JSON.stringify(value));
      const ciphertext = xchacha20poly1305(derivedKey, nonce).encrypt(plaintext);

      sessionStorage.set(`secure_${key}`, {
        salt: bytesToHex(salt),
        nonce: bytesToHex(nonce),
        ciphertext: bytesToHex(ciphertext),
      });
    } catch {
      // Ignore encryption failure
    }
  },

  getSecure: <T = unknown>(key: string, password: string): T | null => {
    try {
      const envelope = sessionStorage.get<{
        salt: string;
        nonce: string;
        ciphertext: string;
      }>(`secure_${key}`);
      if (!envelope?.salt || !envelope?.nonce || !envelope?.ciphertext) {
        return null;
      }

      const derivedKey = pbkdf2(
        sha256,
        new TextEncoder().encode(password),
        hexToBytes(envelope.salt),
        { c: 50000, dkLen: 32 }
      );
      const plaintext = xchacha20poly1305(
        derivedKey,
        hexToBytes(envelope.nonce)
      ).decrypt(hexToBytes(envelope.ciphertext));

      return JSON.parse(new TextDecoder().decode(plaintext)) as T;
    } catch {
      return null;
    }
  },

  removeSecure: (key: string): void => {
    sessionStorage.remove(`secure_${key}`);
  },
};

export const initializeStorage = (): void => {
  statePersistence.clearOldStates();

  const keys = Object.keys(window.sessionStorage);
  keys.forEach((key) => {
    if (key.startsWith('secure_')) {
      sessionStorage.remove(key);
    }
  });
};
