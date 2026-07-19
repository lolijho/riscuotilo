// Applica le migrazioni SQL in ./drizzle (generate con `npm run db:generate`).
// Volutamente autonomo (solo driver pg, niente drizzle-kit): gira anche
// nell'immagine Docker standalone, dove le devDependencies non esistono.
// Le migrazioni applicate sono tracciate nella tabella _migrazioni.

import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const cartella = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'drizzle');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  await client.query(
    'CREATE TABLE IF NOT EXISTS _migrazioni (nome text PRIMARY KEY, applicata_il timestamptz NOT NULL DEFAULT now())',
  );

  const file = (await readdir(cartella)).filter((f) => f.endsWith('.sql')).sort();
  const { rows } = await client.query('SELECT nome FROM _migrazioni');
  const applicate = new Set(rows.map((r) => r.nome));

  for (const nome of file) {
    if (applicate.has(nome)) continue;
    const sql = await readFile(path.join(cartella, nome), 'utf8');
    // drizzle-kit separa gli statement con "--> statement-breakpoint"
    const statements = sql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);

    await client.query('BEGIN');
    try {
      for (const statement of statements) await client.query(statement);
      await client.query('INSERT INTO _migrazioni (nome) VALUES ($1)', [nome]);
      await client.query('COMMIT');
      console.log(`[migrate] applicata ${nome}`);
    } catch (errore) {
      await client.query('ROLLBACK');
      throw new Error(`migrazione ${nome} fallita: ${errore.message}`);
    }
  }
  console.log('[migrate] database aggiornato');
} finally {
  await client.end();
}
