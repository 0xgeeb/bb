import { defineConfig } from 'vitest/config';
import { loadEnvFile } from 'node:process';
import { existsSync } from 'node:fs';

if (existsSync('.env')) loadEnvFile('.env');

export default defineConfig({ test: { include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts', 'apps/web/**/*.test.ts'], exclude: ['**/node_modules/**'] } });
