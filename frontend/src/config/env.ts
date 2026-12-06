// Environment configuration for the frontend application
// In production builds without an explicit VITE_API_URL, API requests use
// same-origin '/api' (proxied cleanly by Nginx to the FastAPI backend).

const rawApiUrl = import.meta.env.VITE_API_URL;
const resolvedApiBaseUrl =
  typeof rawApiUrl === 'string' && rawApiUrl.trim().length > 0
    ? rawApiUrl.trim()
    : import.meta.env.DEV
      ? 'http://localhost:8000'
      : '';

export const env = {
  HCAPTCHA_SITE_KEY: import.meta.env.VITE_HCAPTCHA_SITE_KEY || '',
  API_BASE_URL: resolvedApiBaseUrl,
  IS_DEVELOPMENT: import.meta.env.DEV,
  IS_PRODUCTION: import.meta.env.PROD,
  APP_NAME: import.meta.env.VITE_APP_NAME || 'ZK-PQC Studio',
  APP_VERSION: import.meta.env.VITE_APP_VERSION || '1.0.0',
};

export default env;
