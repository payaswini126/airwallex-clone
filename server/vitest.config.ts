import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { environment: 'node', env: { AIRFLUX_DB: ':memory:' } } });
