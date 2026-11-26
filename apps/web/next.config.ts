import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Load the monorepo-root .env (forceReload: Next has already loaded this app's own dir).
loadEnvConfig(root, process.env.NODE_ENV !== 'production', undefined, true);

const config: NextConfig = {
  transpilePackages: ['@bb/core', '@bb/db', '@bb/auth', '@bb/registry', '@bb/prices'],
  serverExternalPackages: ['postgres'],
  turbopack: { root },
};

export default config;
