import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/db';

if (existsSync('.env')) loadEnvFile('.env');
const databaseUrl = testDatabaseUrl();

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: {
    include: ['lib/**/*.test.ts', 'worker/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Same network settings as the app (longer connect timeout for high-latency links like VPNs).
    setupFiles: ['lib/server/network.ts'],
    // Some tests call live RPCs; a VPN adds latency.
    testTimeout: 20_000,
    // DB tests read DATABASE_URL: point it at the test database, never the dev one.
    env: databaseUrl ? { DATABASE_URL: databaseUrl } : {},
  },
});
