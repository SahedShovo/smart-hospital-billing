import { assertTestDatabaseUrl } from './test-database-safety';
import { assertDatabaseUrlsDiffer } from '../../src/common/utils/database-url.util';

describe('test database safety', () => {
  it('refuses to continue when TEST_DATABASE_URL is missing', () => {
    expect(() => assertTestDatabaseUrl({ DATABASE_URL: 'postgres://app:secret@db/app' }))
      .toThrow(/TEST_DATABASE_URL is required/);
  });

  it('refuses a literal match with DATABASE_URL', () => {
    const url = 'postgres://app:secret@db.example/hospital';
    expect(() => assertTestDatabaseUrl({ DATABASE_URL: url, TEST_DATABASE_URL: url }))
      .toThrow(/separate database/);
  });

  it('refuses equivalent URLs despite protocol, host, and query ordering differences', () => {
    expect(() => assertTestDatabaseUrl({
      DATABASE_URL: 'postgres://app:secret@DB.example:5432/hospital?sslmode=require&connect_timeout=10',
      TEST_DATABASE_URL: 'postgresql://app:secret@db.example/hospital?connect_timeout=10&sslmode=require',
    })).toThrow(/separate database/);
  });

  it('returns a distinct test URL without exposing or changing it', () => {
    const url = 'postgres://tester:private@test-db.example/hospital_test';
    expect(assertTestDatabaseUrl({
      DATABASE_URL: 'postgres://app:private@db.example/hospital',
      TEST_DATABASE_URL: url,
    })).toBe(url);
  });

  it('blocks a resource seed target that is equivalent to TEST_DATABASE_URL', () => {
    expect(() => assertDatabaseUrlsDiffer(
      'postgres://app:secret@DEV.example:5432/hospital?sslmode=require',
      'postgresql://app:secret@dev.example/hospital?sslmode=require',
      'DATABASE_URL',
      'TEST_DATABASE_URL',
    )).toThrow(/separate database/);
  });
});
