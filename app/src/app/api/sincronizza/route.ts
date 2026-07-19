// POST /api/sincronizza  { aziendaId }
// Scarica i movimenti via RoxPay (AIS) e lancia la riconciliazione.
// In produzione: chiamata da cron 4 volte al giorno.

import { NextRequest, NextResponse } from 'next/server';
import { sincronizzaAzienda } from '@/lib/sincronizzazione';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { aziendaId } = await req.json();
  if (typeof aziendaId !== 'string') {
    return NextResponse.json({ errore: 'aziendaId mancante' }, { status: 400 });
  }
  const esito = await sincronizzaAzienda(aziendaId);
  return NextResponse.json(esito);
}
