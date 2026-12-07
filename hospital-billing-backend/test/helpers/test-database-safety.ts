import 'dotenv/config';
import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from '../../src/database/schema';

type Environment = Record<string, string | undefined>;

function normalizedDatabaseUrl(value: string): string {
  try {
    const url = new URL(value);
    const protocol = ['postgres:', 'postgresql:'].includes(url.protocol)
      ? 'postgres:'
      : url.protocol.toLowerCase();
    const port = url.port || (protocol === 'postgres:' ? '5432' : '');
    const query = [...url.searchParams.entries()]
      .sort(([keyA, valueA], [keyB, valueB]) =>
        keyA.localeCompare(keyB) || valueA.localeCompare(valueB),
      )
      .map(([key, item]) => `${encodeURIComponent(key)}=${encodeURIComponent(item)}`)
      .join('&');

    return [
      protocol,
      url.username,
      url.password,
      url.hostname.toLowerCase(),
      port,
      url.pathname.replace(/\/+$/, ''),
      query,
    ].join('|');
  } catch {
    return value.trim();
  }
}

export function assertTestDatabaseUrl(environment: Environment = process.env): string {
  const testUrl = environment.TEST_DATABASE_URL?.trim();
  if (!testUrl) {
    throw new Error(
      'TEST_DATABASE_URL is required for database-backed tests. No database connection was opened.',
    );
  }

  const applicationUrl = environment.DATABASE_URL?.trim();
  if (
    applicationUrl &&
    (testUrl === applicationUrl ||
      normalizedDatabaseUrl(testUrl) === normalizedDatabaseUrl(applicationUrl))
  ) {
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
