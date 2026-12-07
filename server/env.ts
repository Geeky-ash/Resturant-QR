// Load .env / .env.local (and the .env.development* or .env.production* variants) the same way
// Next.js does, before anything reads process.env. Import this first: the store decides between
// Postgres and the JSON file from DATABASE_URL when it loads. On a host like Render the values
// come from its settings instead, and variables that are already set are never overwritten.
import * as nextEnvModule from '@next/env';

// @next/env is CommonJS. Loaded as an ES module (how `tsx server.ts` runs) its functions sit on
// `.default`; loaded as CommonJS they sit on the module itself. Handle both.
type NextEnv = typeof import('@next/env');
const { loadEnvConfig } = ((nextEnvModule as unknown as { default?: NextEnv }).default ?? nextEnvModule) as NextEnv;

loadEnvConfig(process.cwd(), process.env.npm_lifecycle_event === 'dev', { info: () => {}, error: console.error });
