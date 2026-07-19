// POST /api/roxpay/webhook
// Riceve le notifiche RoxPay (esito bonifico PISP, eventi SDD, ecc.).
// TODO(manuale-roxpay): formato payload, tipi di evento e verifica firma
// (ROXPAY_WEBHOOK_SECRET) vanno completati con il manuale.

import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const payload = await req.json().catch(() => null);
  if (!payload) return NextResponse.json({ errore: 'payload non valido' }, { status: 400 });

  // TODO(manuale-roxpay): verificare la firma della richiesta prima di fidarsi
  // TODO(manuale-roxpay): gestire gli eventi (es. bonifico completato →
  // marca LinkPagamento PAGATO e aggiorna la fattura)
  console.log('[roxpay-webhook] evento ricevuto', JSON.stringify(payload).slice(0, 500));

  return NextResponse.json({ ricevuto: true });
}
