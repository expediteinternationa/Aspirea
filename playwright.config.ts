import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const localChromium = join(
  process.env.LOCALAPPDATA ?? '',
  'ms-playwright',
  'chromium-1248',
  'chrome-win64',
  'chrome.exe',
);

const channel = process.env.PLAYWRIGHT_CHANNEL;
const executablePath =
  !channel ? process.env.PLAYWRIGHT_EXECUTABLE_PATH || (existsSync(localChromium) ? localChromium : undefined) : undefined;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3100',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    channel: channel || undefined,
    launchOptions: executablePath ? { executablePath } : undefined,
  },
});
