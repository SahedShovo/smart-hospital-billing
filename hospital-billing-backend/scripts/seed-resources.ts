import 'dotenv/config';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../src/database/schema';
import { resources } from '../src/database/schema';
import { Money } from '../src/common/utils/money.util';
import { assertDatabaseUrlsDiffer } from '../src/common/utils/database-url.util';

async function seedResources() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error('DATABASE_URL is required to seed development resources');
  assertDatabaseUrlsDiffer(
    databaseUrl,
    process.env.TEST_DATABASE_URL,
    'DATABASE_URL',
    'TEST_DATABASE_URL',
  );

  const sql = neon(databaseUrl);
  const db = drizzle(sql, { schema });
  const seedRows = [
    { name: 'ICU Bed', type: 'BED', hourlyRate: Money.of('500.00').toDb(), active: true },
    { name: 'Ventilator', type: 'EQUIPMENT', hourlyRate: Money.of('800.00').toDb(), active: true },
  ];
  const inserted = await db.insert(resources)
    .values(seedRows)
    .onConflictDoNothing({ target: resources.name })
    .returning({ id: resources.id, name: resources.name });

  process.stdout.write(`Resource seed complete. Inserted ${inserted.length}; existing rows were preserved.\n`);
}

seedResources().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('must point to a separate database')) {
    process.stderr.write(`${message}\n`);
  } else {
    process.stderr.write('Resource seed failed. Check DATABASE_URL and database connectivity.\n');
  }
  process.exitCode = 1;
});
