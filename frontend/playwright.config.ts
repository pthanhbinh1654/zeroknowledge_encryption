import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '../backend');
const winVenvPython = path.join(backendDir, '.venv', 'Scripts', 'python.exe');
const posixVenvPython = path.join(backendDir, '.venv', 'bin', 'python');
const pythonBin = fs.existsSync(winVenvPython)
  ? winVenvPython
  : fs.existsSync(posixVenvPython)
    ? posixVenvPython
    : process.platform === 'win32'
      ? 'python'
      : 'python3';

const e2eTmpDir = path.join(os.tmpdir(), 'zk-handoff-e2e');
const backendPort = 8011;

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Reuse installed Chrome locally to avoid 300MB browser download; CI uses bundled Chromium
        channel: process.env.CI ? undefined : 'chrome',
      },
    },
  ],
  webServer: [
    {
      command: `"${pythonBin}" -m uvicorn main:app --host 127.0.0.1 --port ${backendPort}`,
      cwd: backendDir,
      url: `http://127.0.0.1:${backendPort}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        DATABASE_BACKEND: 'sqlite',
        STORAGE_BACKEND: 'local',
        SQLITE_DB_PATH: path.join(e2eTmpDir, 'e2e_handoff.db'),
        LOCAL_STORAGE_DIR: path.join(e2eTmpDir, 'e2e_storage'),
        TESTING: 'false',
        // Isolate E2E runs from any developer's local backend/.env SMTP credentials
        SMTP_USERNAME: '',
        SMTP_PASSWORD: '',
      },
    },
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        VITE_PROXY_TARGET: `http://127.0.0.1:${backendPort}`,
      },
    },
  ],
});
