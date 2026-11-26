import 'server-only';
import { createDb, type Db } from '@/lib/db';

const g = globalThis as unknown as { __bbDb?: Db };

/** One pool per server process (survives dev hot reloads). */
export function db(): Db {
  g.__bbDb ??= createDb();
  return g.__bbDb;
}
