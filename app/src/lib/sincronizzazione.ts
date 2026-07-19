// Sincronizzazione movimenti via RoxPay (AIS) + riconciliazione.
// In produzione va chiamata da un cron 4 volte al giorno per conto
// (costo AIS €0,10 a verifica).

import { eq } from 'drizzle-orm';
import { db } from './db';
import { contiBancari, movimentiBancari } from './db/schema';
import { creaRoxPayClient } from './roxpay/client';
import { riconciliaAzienda, type EsitoRiconciliazione } from './riconciliazione';

export interface EsitoSincronizzazione extends EsitoRiconciliazione {
  movimentiImportati: number;
}

export async function sincronizzaAzienda(aziendaId: string): Promise<EsitoSincronizzazione> {
  const roxpay = creaRoxPayClient();
  const conti = await db.query.contiBancari.findMany({
    where: eq(contiBancari.aziendaId, aziendaId),
  });

  let importati = 0;
  for (const conto of conti) {
    if (!conto.consensoId) continue;

    // refresh del consenso/snapshot lato RoxPay prima di leggere i movimenti
    await roxpay.sincronizzaConsenso(conto.consensoId);

    const dal = conto.ultimaSincronizzazione ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const movimenti = await roxpay.listaMovimenti(conto.consensoId, conto.iban, dal);

    for (const m of movimenti) {
      // conflitto su (contoId, idEsterno) ignorato: sincronizzare più volte non duplica
      const inserito = await db
        .insert(movimentiBancari)
        .values({
          contoId: conto.id,
          idEsterno: m.idEsterno,
          dataContabile: m.dataContabile,
          importoCent: m.importoCent,
          valuta: m.valuta,
          causale: m.causale,
          controparte: m.controparte,
          ibanControparte: m.ibanControparte,
        })
        .onConflictDoNothing()
        .returning({ id: movimentiBancari.id });
      if (inserito.length > 0) importati += 1;
    }

    await db
      .update(contiBancari)
      .set({ ultimaSincronizzazione: new Date() })
      .where(eq(contiBancari.id, conto.id));
  }

  const esito = await riconciliaAzienda(aziendaId);
  return { ...esito, movimentiImportati: importati };
}
