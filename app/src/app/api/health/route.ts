// GET /api/health — usato dall'HEALTHCHECK Docker/Coolify.
// Verifica anche la connessione al database.

import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, errore: (e as Error).message }, { status: 503 });
  }
}
