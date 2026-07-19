// POST /api/solleciti  { fatturaId, tipo }
// Invia un sollecito per una fattura e lo registra in timeline.

import { NextRequest, NextResponse } from 'next/server';
import { inviaSollecito } from '@/lib/solleciti';
import { TIPI_SOLLECITO, type TipoSollecito } from '@/lib/tipi';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { fatturaId, tipo } = await req.json();
  if (typeof fatturaId !== 'string' || !TIPI_SOLLECITO.includes(tipo)) {
    return NextResponse.json(
      { errore: `servono fatturaId e tipo (${TIPI_SOLLECITO.join(', ')})` },
      { status: 400 },
    );
  }
  await inviaSollecito(fatturaId, tipo as TipoSollecito);
  return NextResponse.json({ ok: true });
}
