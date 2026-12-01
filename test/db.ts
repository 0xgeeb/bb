/**
 * Test database: tests never touch the dev database from `.env`.
 * Uses TEST_DATABASE_URL, or the dev server with the database name `bb_test`.
 */
export function testDatabaseUrl(): string | undefined {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (!process.env.DATABASE_URL) return undefined;
  const u = new URL(process.env.DATABASE_URL);
  u.pathname = '/bb_test';
  return u.toString();
}
