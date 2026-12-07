// Load .env / .env.local (and the .env.development* or .env.production* variants) the same way
// Next.js does, before anything reads process.env. Import this first: the store decides between
// Postgres and the JSON file from DATABASE_URL when it loads. On a host like Render the values
// come from its settings instead, and variables that are already set are never overwritten.
import nextEnv from '@next/env'; // CommonJS package: default import, not a named one

nextEnv.loadEnvConfig(process.cwd(), process.env.npm_lifecycle_event === 'dev', { info: () => {}, error: console.error });
