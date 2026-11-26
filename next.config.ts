import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['postgres'],
  // Worker and CLI code lives alongside the app but is never bundled into it.
  outputFileTracingExcludes: { '*': ['./worker/**'] },
};

export default config;
