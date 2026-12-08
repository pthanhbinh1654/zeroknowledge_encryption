/**
 * HTTP API Client & Token Manager
 * ===============================
 * Centralized Axios client with JWT Bearer authentication, token expiration
 * checks, automatic refresh handling, and upload progress callbacks.
 */

import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
} from 'axios';
import env from '../config/env';
import type { AuthTokens } from '../types/api';

const ACCESS_TOKEN_KEY = 'access_token';
const REFRESH_TOKEN_KEY = 'refresh_token';
const TOKEN_TYPE_KEY = 'token_type';
const TOKEN_EXPIRES_AT_KEY = 'token_expires_at';

export class TokenManager {
  static setTokens(tokens: AuthTokens): void {
    if (tokens.access_token) {
      localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
    }
    if (tokens.refresh_token) {
      localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
    }
    localStorage.setItem(TOKEN_TYPE_KEY, tokens.token_type || 'bearer');

    const expiresInMs = (tokens.expires_in || 1800) * 1000;
    localStorage.setItem(TOKEN_EXPIRES_AT_KEY, String(Date.now() + expiresInMs));
  }

  static getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  static getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  static clearTokens(): void {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(TOKEN_TYPE_KEY);
    localStorage.removeItem(TOKEN_EXPIRES_AT_KEY);
  }

  static hasTokens(): boolean {
    return Boolean(this.getAccessToken());
  }

  static isTokenExpired(): boolean {
    const token = this.getAccessToken();
    if (!token) return true;

    // Decode JWT exp claim when token is a 3-part JWT
    const parts = token.split('.');
    if (parts.length === 3) {
      try {
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(base64));
        if (typeof payload.exp === 'number') {
          return Date.now() >= payload.exp * 1000;
        }
      } catch {
        // Fallback to stored timestamp below
      }
    }

    const expiresAt = Number(localStorage.getItem(TOKEN_EXPIRES_AT_KEY) || '0');
    if (!expiresAt) return false;
    return Date.now() >= expiresAt;
  }
}

const baseApiUrl = `${env.API_BASE_URL.replace(/\/+$/, '')}/api`;

export const apiClient: AxiosInstance = axios.create({
  baseURL: baseApiUrl,
  timeout: 60000,
  headers: {
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = TokenManager.getAccessToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (
      error?.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/refresh')
    ) {
      const refreshToken = TokenManager.getRefreshToken();
      if (refreshToken) {
        originalRequest._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${baseApiUrl}/auth/refresh`, { refresh_token: refreshToken })
              .then((res) => {
                const newToken = res.data?.access_token as string | undefined;
                if (newToken) {
                  TokenManager.setTokens({
                    access_token: newToken,
                    refresh_token: refreshToken,
                    token_type: 'bearer',
                    expires_in: 1800,
                  });
                  return newToken;
                }
                return null;
              })
              .catch(() => {
                TokenManager.clearTokens();
                return null;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }

          const newAccessToken = await refreshPromise;
          if (newAccessToken) {
            originalRequest.headers = {
              ...(originalRequest.headers || {}),
              Authorization: `Bearer ${newAccessToken}`,
            };
            return apiClient(originalRequest);
          }
        } catch {
          TokenManager.clearTokens();
        }
      }
    }
    return Promise.reject(error);
  }
);

function isAxiosConfigObject(obj: unknown): obj is AxiosRequestConfig {
  if (!obj || typeof obj !== 'object') return false;
  const candidate = obj as Record<string, unknown>;
  return (
    'responseType' in candidate ||
    'headers' in candidate ||
    'params' in candidate ||
    'timeout' in candidate ||
    'signal' in candidate ||
    'onDownloadProgress' in candidate
  );
}

export class ApiClient {
  static async get<T = Record<string, unknown>>(
    url: string,
    paramsOrConfig?: Record<string, unknown> | AxiosRequestConfig
  ): Promise<T> {
    const config: AxiosRequestConfig | undefined = paramsOrConfig
      ? isAxiosConfigObject(paramsOrConfig)
        ? paramsOrConfig
        : { params: paramsOrConfig }
      : undefined;

    const response: AxiosResponse<T> = await apiClient.get(url, config);
    if (config?.responseType === 'blob') {
      return { data: response.data } as unknown as T;
    }
    return response.data;
  }

  static async post<T = Record<string, unknown>>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig
  ): Promise<T> {
    const response: AxiosResponse<T> = await apiClient.post(url, data, config);
    return response.data;
  }

  static async put<T = Record<string, unknown>>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig
  ): Promise<T> {
    const response: AxiosResponse<T> = await apiClient.put(url, data, config);
    return response.data;
  }

  static async delete<T = Record<string, unknown>>(
    url: string,
    config?: AxiosRequestConfig
  ): Promise<T> {
    const response: AxiosResponse<T> = await apiClient.delete(url, config);
    return response.data;
  }

  static async uploadFile<T = Record<string, unknown>>(
    url: string,
    formData: FormData,
    onProgress?: (progress: number) => void
  ): Promise<T> {
    const response: AxiosResponse<T> = await apiClient.post(url, formData, {
      timeout: 300000,
      onUploadProgress: (event) => {
        if (onProgress && event.total) {
          onProgress(Math.round((event.loaded * 100) / event.total));
        }
      },
    });
    return response.data;
  }
}

export default ApiClient;
