import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The API sizes and compresses every cover before it is stored.
  { rules: { '@next/next/no-img-element': 'off' } },
  globalIgnores(['.next/**', 'next-env.d.ts']),
]);
