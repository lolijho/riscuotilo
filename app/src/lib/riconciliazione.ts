// Motore di riconciliazione: incrocia i movimenti bancari non riconciliati
// con le fatture aperte e aggiorna gli stati.
//
// Regole di matching, in ordine di forza:
//   1. la causale del movimento contiene il numero fattura;
//   2. l'importo del movimento coincide col residuo di una sola fattura aperta
//      dello stesso cliente (per controparte simile);
//   3. l'importo coincide col residuo di una sola fattura aperta in assoluto.
// Un accredito minore del residuo con numero fattura in causale = pagamento parziale.

import { and, eq, gt, inArray, ne } from 'drizzle-orm';
import { db } from './db';
import { contiBancari, fatture, movimentiBancari } from './db/schema';
import type { StatoFattura } from './tipi';

const GIORNI_A_RISCHIO = 30; // scaduta da oltre N giorni dopo un sollecito

export interface EsitoRiconciliazione {
  movimentiEsaminati: number;
  movimentiRiconciliati: number;
  fattureAggiornate: number;
}

function normalizza(testo: string): string {
  return testo.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export async function riconciliaAzienda(aziendaId: string): Promise<EsitoRiconciliazione> {
  const fattureAperte = await db.query.fatture.findMany({
    where: and(eq(fatture.aziendaId, aziendaId), ne(fatture.stato, 'PAGATA')),
    with: { cliente: true },
  });

  const contiAzienda = await db
    .select({ id: contiBancari.id })
    .from(contiBancari)
    .where(eq(contiBancari.aziendaId, aziendaId));
  const movimenti = contiAzienda.length
    ? await db.query.movimentiBancari.findMany({
        where: and(
          eq(movimentiBancari.riconciliato, false),
          gt(movimentiBancari.importoCent, 0),
          inArray(movimentiBancari.contoId, contiAzienda.map((c) => c.id)),
        ),
      })
    : [];

  let riconciliati = 0;
  const fattureToccate = new Set<string>();

  for (const mov of movimenti) {
    const causale = normalizza(mov.causale ?? '');
    const controparte = normalizza(mov.controparte ?? '');

    const candidata =
      // 1. numero fattura in causale
      fattureAperte.find(
        (f) =>
          causale.length > 0 &&
          causale.includes(normalizza(f.numero)) &&
          f.importoIncassatoCent < f.importoTotaleCent,
      ) ??
      // 2. importo esatto + controparte simile al cliente
      soloUna(
        fattureAperte.filter(
          (f) =>
            f.importoTotaleCent - f.importoIncassatoCent === mov.importoCent &&
            controparte.length > 0 &&
            (controparte.includes(normalizza(f.cliente.denominazione)) ||
              normalizza(f.cliente.denominazione).includes(controparte)),
        ),
      ) ??
      // 3. importo esatto, unica fattura aperta con quel residuo
      soloUna(
        fattureAperte.filter(
          (f) => f.importoTotaleCent - f.importoIncassatoCent === mov.importoCent,
        ),
      );

    if (!candidata) continue;

    const residuo = candidata.importoTotaleCent - candidata.importoIncassatoCent;
    const applicato = Math.min(mov.importoCent, residuo);
    candidata.importoIncassatoCent += applicato;

    await db
      .update(movimentiBancari)
      .set({ riconciliato: true, fatturaId: candidata.id })
      .where(eq(movimentiBancari.id, mov.id));
    await db
      .update(fatture)
      .set({ importoIncassatoCent: candidata.importoIncassatoCent })
      .where(eq(fatture.id, candidata.id));
    riconciliati += 1;
    fattureToccate.add(candidata.id);
  }

  const aggiornate = await aggiornaStati(aziendaId);
  return {
    movimentiEsaminati: movimenti.length,
    movimentiRiconciliati: riconciliati,
    fattureAggiornate: Math.max(aggiornate, fattureToccate.size),
  };
}

function soloUna<T>(lista: T[]): T | undefined {
  return lista.length === 1 ? lista[0] : undefined;
}

// Ricalcola lo stato di ogni fattura dell'azienda in base a incassato,
// scadenza e solleciti. Ritorna quante fatture hanno cambiato stato.
export async function aggiornaStati(aziendaId: string): Promise<number> {
  const oggi = new Date();
  const tutte = await db.query.fatture.findMany({
    where: eq(fatture.aziendaId, aziendaId),
    with: { solleciti: true },
  });

  let cambi = 0;
  for (const f of tutte) {
    let nuovo: StatoFattura;
    if (f.importoIncassatoCent >= f.importoTotaleCent) {
      nuovo = 'PAGATA';
    } else if (f.dataScadenza >= oggi) {
      nuovo = f.importoIncassatoCent > 0 ? 'PARZIALE' : 'DA_INCASSARE';
    } else {
      const giorniScaduta = Math.floor(
        (oggi.getTime() - f.dataScadenza.getTime()) / (24 * 60 * 60 * 1000),
      );
      const haSollecito = f.solleciti.length > 0;
      if (haSollecito && giorniScaduta > GIORNI_A_RISCHIO) nuovo = 'A_RISCHIO';
      else if (haSollecito) nuovo = 'IN_SOLLECITO';
      else nuovo = 'SCADUTA';
    }
    if (nuovo !== f.stato) {
      await db.update(fatture).set({ stato: nuovo }).where(eq(fatture.id, f.id));
      cambi += 1;
    }
  }
  return cambi;
}
