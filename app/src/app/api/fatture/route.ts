// GET  /api/fatture?aziendaId=...        → lista fatture
// POST /api/fatture  (multipart, file=XML FatturaPA, aziendaId)
//   Carica una fattura elettronica: parse XML, crea/riusa il cliente,
//   crea la fattura e il suo link di pagamento.

import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { clienti, fatture, linkPagamenti } from '@/lib/db/schema';
import { parseFatturaPA } from '@/lib/fatturapa';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const aziendaId = req.nextUrl.searchParams.get('aziendaId');
  if (!aziendaId) return NextResponse.json({ errore: 'aziendaId mancante' }, { status: 400 });

  const lista = await db.query.fatture.findMany({
    where: eq(fatture.aziendaId, aziendaId),
    with: { cliente: true, linkPagamento: true },
    orderBy: [asc(fatture.dataScadenza)],
  });
  return NextResponse.json(lista);
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const aziendaId = form.get('aziendaId');
  const file = form.get('file');
  if (typeof aziendaId !== 'string' || !(file instanceof File)) {
    return NextResponse.json({ errore: 'servono aziendaId e file XML' }, { status: 400 });
  }

  const xml = await file.text();
  let estratta;
  try {
    estratta = parseFatturaPA(xml);
  } catch (e) {
    return NextResponse.json({ errore: (e as Error).message }, { status: 422 });
  }

  const esistente = await db.query.fatture.findFirst({
    where: and(eq(fatture.aziendaId, aziendaId), eq(fatture.numero, estratta.numero)),
  });
  if (esistente) {
    return NextResponse.json({ errore: `fattura ${estratta.numero} già presente` }, { status: 409 });
  }

  const cliente = await trovaOCreaCliente(aziendaId, estratta.cliente);

  const [fattura] = await db
    .insert(fatture)
    .values({
      aziendaId,
      clienteId: cliente.id,
      numero: estratta.numero,
      dataEmissione: estratta.dataEmissione,
      dataScadenza: estratta.dataScadenza,
      importoTotaleCent: estratta.importoTotaleCent,
      xmlOriginale: xml,
    })
    .returning();

  const [link] = await db
    .insert(linkPagamenti)
    .values({ fatturaId: fattura.id, token: randomUUID().replace(/-/g, '') })
    .returning();

  return NextResponse.json({ ...fattura, cliente, linkPagamento: link }, { status: 201 });
}

async function trovaOCreaCliente(
  aziendaId: string,
  dati: { denominazione: string; partitaIva: string | null; codiceFiscale: string | null },
) {
  if (dati.partitaIva) {
    const perIva = await db.query.clienti.findFirst({
      where: and(eq(clienti.aziendaId, aziendaId), eq(clienti.partitaIva, dati.partitaIva)),
    });
    if (perIva) return perIva;
  }
  const perNome = await db.query.clienti.findFirst({
    where: and(eq(clienti.aziendaId, aziendaId), eq(clienti.denominazione, dati.denominazione)),
  });
  if (perNome) return perNome;

  const [nuovo] = await db
    .insert(clienti)
    .values({
      aziendaId,
      denominazione: dati.denominazione,
      partitaIva: dati.partitaIva,
      codiceFiscale: dati.codiceFiscale,
    })
    .returning();
  return nuovo;
}
