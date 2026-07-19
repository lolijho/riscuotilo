// Dati demo: un'azienda, un conto collegato (mock), tre clienti e quattro
// fatture in stati diversi. Coerenti con i movimenti del RoxPayMockClient
// così la sincronizzazione demo riconcilia davvero qualcosa.

import { and, eq } from 'drizzle-orm';
import { db } from '../src/lib/db';
import { aziende, clienti, contiBancari, fatture, linkPagamenti } from '../src/lib/db/schema';

const giorni = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

async function main() {
  let azienda = await db.query.aziende.findFirst({
    where: eq(aziende.partitaIva, '01234567890'),
  });
  if (!azienda) {
    [azienda] = await db
      .insert(aziende)
      .values({
        ragioneSociale: 'Termoidraulica Demo SRL',
        partitaIva: '01234567890',
        email: 'amministrazione@termodemo.it',
      })
      .returning();
  }

  await db
    .insert(contiBancari)
    .values({
      aziendaId: azienda.id,
      iban: 'IT60X0542811101000000123456',
      nomeBanca: 'Banca Demo',
      consensoId: 'mock-consenso-3456',
    })
    .onConflictDoNothing();

  async function cliente(denominazione: string, partitaIva: string, email: string) {
    const esistente = await db.query.clienti.findFirst({
      where: and(eq(clienti.aziendaId, azienda!.id), eq(clienti.partitaIva, partitaIva)),
    });
    if (esistente) return esistente;
    const [nuovo] = await db
      .insert(clienti)
      .values({ aziendaId: azienda!.id, denominazione, partitaIva, email })
      .returning();
    return nuovo;
  }

  const rossi = await cliente('Rossi Impianti SRL', '11111111111', 'amministrazione@rossimpianti.it');
  const bianchi = await cliente('Bianchi Costruzioni', '22222222222', 'info@bianchicostruzioni.it');
  const verdi = await cliente('Condominio Verdi', '33333333333', 'condominio.verdi@example.com');

  async function fattura(
    numero: string,
    clienteId: string,
    importoCent: number,
    emissione: Date,
    scadenza: Date,
  ) {
    const esistente = await db.query.fatture.findFirst({
      where: and(eq(fatture.aziendaId, azienda!.id), eq(fatture.numero, numero)),
    });
    if (esistente) return;
    const [nuova] = await db
      .insert(fatture)
      .values({
        aziendaId: azienda!.id,
        clienteId,
        numero,
        dataEmissione: emissione,
        dataScadenza: scadenza,
        importoTotaleCent: importoCent,
      })
      .returning();
    await db
      .insert(linkPagamenti)
      .values({ fatturaId: nuova.id, token: `demo${numero.replaceAll('/', '')}` })
      .onConflictDoNothing();
  }

  await fattura('2026/001', rossi.id, 150000, giorni(-40), giorni(-10)); // sarà riconciliata dal mock
  await fattura('2026/002', bianchi.id, 240000, giorni(-35), giorni(-5)); // acconto dal mock → PARZIALE
  await fattura('2026/003', verdi.id, 89000, giorni(-20), giorni(-2)); // scaduta, da sollecitare
  await fattura('2026/004', rossi.id, 320000, giorni(-5), giorni(25)); // non ancora scaduta

  console.log('Seed completato: azienda', azienda.ragioneSociale);
}

main().then(() => process.exit(0));
