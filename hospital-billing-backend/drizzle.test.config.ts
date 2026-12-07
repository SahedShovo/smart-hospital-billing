import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';
import { assertTestDatabaseUrl } from './test/helpers/test-database-safety';

export default defineConfig({
  schema: './src/database/schema/index.ts',
  out: './src/database/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: assertTestDatabaseUrl(process.env),
  },
  strict: true,
  verbose: true,
});
