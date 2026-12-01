import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { testDatabaseUrl } from './db';

/** Creates the test database if missing, brings it to the latest migration and empties it. */
export default async function setup() {
  const url = testDatabaseUrl();
  if (!url) return;
  const name = new URL(url).pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const sql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  try {
    const [exists] = await sql`select 1 from pg_database where datname = ${name}`;
    if (!exists) await sql.unsafe(`create database "${name.replace(/"/g, '""')}"`);
  } finally {
    await sql.end();
  }
  const client = postgres(url, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../lib/db/migrations', import.meta.url)) });
  // Each run starts from empty tables, so leftovers from a crashed run can't affect it.
  const tables = await client<{ name: string }[]>`select tablename as name from pg_tables where schemaname = 'public'`;
  if (tables.length) await client.unsafe(`truncate ${tables.map((t) => `"${t.name}"`).join(', ')} restart identity cascade`);
  await client.end();
}
