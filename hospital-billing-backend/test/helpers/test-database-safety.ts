import 'dotenv/config';
import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from '../../src/database/schema';
import { assertDatabaseUrlsDiffer } from '../../src/common/utils/database-url.util';

type Environment = Record<string, string | undefined>;

export function assertTestDatabaseUrl(environment: Environment = process.env): string {
  const testUrl = environment.TEST_DATABASE_URL?.trim();
  if (!testUrl) {
    throw new Error(
      'TEST_DATABASE_URL is required for database-backed tests. No database connection was opened.',
    );
  }

  const applicationUrl = environment.DATABASE_URL?.trim();
  try {
    assertDatabaseUrlsDiffer(testUrl, applicationUrl, 'TEST_DATABASE_URL', 'DATABASE_URL');
  } catch {
    throw new Error(
      'TEST_DATABASE_URL must point to a separate database from DATABASE_URL. No database connection was opened.',
    );
  }

  return testUrl;
}

export function createTestDatabase() {
  const connectionString = assertTestDatabaseUrl(process.env);
  const pool = new Pool({ connectionString, max: 20 });
  const db = drizzle(pool, { schema });
  return { db, pool };
}
