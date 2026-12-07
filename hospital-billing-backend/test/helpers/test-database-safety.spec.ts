import { assertTestDatabaseUrl } from './test-database-safety';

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
});
