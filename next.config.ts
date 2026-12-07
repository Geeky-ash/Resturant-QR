import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Server pages read the store, which can load the Postgres client; keep it out of the bundle.
  serverExternalPackages: ['pg'],
};

export default config;
