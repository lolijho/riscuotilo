import { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './db/schema';

type Db = NodePgDatabase<typeof schema>;

const globale = globalThis as unknown as { __pool?: Pool; __db?: Db };

const pool =
  globale.__pool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
  });

export const db: Db = globale.__db ?? drizzle(pool, { schema });

if (process.env.NODE_ENV !== 'production') {
  globale.__pool = pool;
  globale.__db = db;
}
