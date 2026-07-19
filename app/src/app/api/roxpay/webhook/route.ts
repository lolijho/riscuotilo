// POST /api/roxpay/webhook
// Riceve le notifiche RoxPay. I webhook v4 si registrano via
// POST /api/v4/webhooks/create passando Headers custom: noi registriamo
// { Key: "X-Riscuotilo-Secret", Value: ROXPAY_WEBHOOK_SECRET } e qui
// verifichiamo quell'header prima di fidarci del payload
// (vedi scripts/roxpay-webhook.ts per la registrazione).
//
// Quando creiamo un payment link o un PIS passiamo come TransactionId il
// token del nostro LinkPagamento: se l'evento lo contiene con uno stato di
// successo, marchiamo il link PAGATO e aggiorniamo la fattura.

import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { fatture, linkPagamenti } from '@/lib/db/schema';
import { aggiornaStati } from '@/lib/riconciliazione';

export const dynamic = 'force-dynamic';

// Stati transazione considerati "incasso riuscito" (la lista completa è su
// GET /api/v4/info/transaction-statuses; qui i valori tipici di successo).
const STATI_SUCCESSO = new Set(['authorized', 'captured', 'settled', 'completed', 'success', 'paid', 'executed']);

function cerca(oggetto: unknown, ...nomi: string[]): string | null {
  if (typeof oggetto !== 'object' || oggetto === null) return null;
  const record = oggetto as Record<string, unknown>;
  for (const nome of nomi) {
    const valore = record[nome];
    if (typeof valore === 'string' || typeof valore === 'number') return String(valore);
  }
  // ricerca a un livello di profondità (l'evento può incapsulare i dati)
  for (const valore of Object.values(record)) {
    if (typeof valore === 'object' && valore !== null && !Array.isArray(valore)) {
      const trovato = cerca(valore, ...nomi);
      if (trovato) return trovato;
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  const segreto = process.env.ROXPAY_WEBHOOK_SECRET;
  if (segreto && req.headers.get('x-riscuotilo-secret') !== segreto) {
    return NextResponse.json({ errore: 'non autorizzato' }, { status: 401 });
  }

  const payload = await req.json().catch(() => null);
  if (!payload) return NextResponse.json({ errore: 'payload non valido' }, { status: 400 });

  const transactionId = cerca(payload, 'TransactionId', 'transaction_id', 'ExternalId', 'external_id');
  const stato = cerca(payload, 'Status', 'status', 'TransactionStatus', 'transaction_status');

  if (transactionId && stato && STATI_SUCCESSO.has(stato.toLowerCase())) {
    const link = await db.query.linkPagamenti.findFirst({
      where: eq(linkPagamenti.token, transactionId),
      with: { fattura: true },
    });
    if (link && link.stato !== 'PAGATO') {
      await db
        .update(linkPagamenti)
        .set({ stato: 'PAGATO', pagatoIl: new Date() })
        .where(eq(linkPagamenti.id, link.id));
      await db
        .update(fatture)
        .set({ importoIncassatoCent: link.fattura.importoTotaleCent })
        .where(eq(fatture.id, link.fatturaId));
      await aggiornaStati(link.fattura.aziendaId);
      console.log(`[roxpay-webhook] fattura ${link.fattura.numero} pagata (stato evento: ${stato})`);
    }
  } else {
    console.log('[roxpay-webhook] evento non collegato a un link:', JSON.stringify(payload).slice(0, 300));
  }

  return NextResponse.json({ ricevuto: true });
}
