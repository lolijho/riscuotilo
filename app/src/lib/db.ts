import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from './db/schema';

type Db = LibSQLDatabase<typeof schema>;

const globale = globalThis as unknown as { __client?: Client; __db?: Db };

const client =
  globale.__client ?? createClient({ url: process.env.DATABASE_URL ?? 'file:dev.db' });

export const db: Db = globale.__db ?? drizzle(client, { schema });

if (process.env.NODE_ENV !== 'production') {
  globale.__client = client;
  globale.__db = db;
}
