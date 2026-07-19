// Collegamento conto bancario via RoxPay AIS — due passi:
//
// POST /api/conti { aziendaId, titolare: { nome, cognome, email,
//                   dataNascita, luogoNascita, codiceFiscale } }
//   → crea il consenso e ritorna { userRef, urlAutorizzazione }:
//     reindirizza il cliente a urlAutorizzazione (pagina della sua banca).
//
// PUT /api/conti { aziendaId, userRef }
//   → da chiamare al ritorno dalla banca: sincronizza il consenso, legge i
//     conti dallo snapshot e li registra come ContoBancario dell'azienda.

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { contiBancari } from '@/lib/db/schema';
import { creaRoxPayClient } from '@/lib/roxpay/client';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { aziendaId, titolare } = await req.json();
  if (typeof aziendaId !== 'string' || typeof titolare !== 'object' || titolare === null) {
    return NextResponse.json({ errore: 'servono aziendaId e titolare' }, { status: 400 });
  }

  const urlBase = process.env.URL_PUBBLICO ?? 'http://localhost:3000';
  try {
    const consenso = await creaRoxPayClient().creaConsensoAis(
      titolare,
      `${urlBase}/conti/collegato?esito=ok`,
      `${urlBase}/conti/collegato?esito=ko`,
    );
    return NextResponse.json(consenso, { status: 201 });
  } catch (e) {
    return NextResponse.json({ errore: (e as Error).message }, { status: 502 });
  }
}

export async function PUT(req: NextRequest) {
  const { aziendaId, userRef } = await req.json();
  if (typeof aziendaId !== 'string' || typeof userRef !== 'string') {
    return NextResponse.json({ errore: 'servono aziendaId e userRef' }, { status: 400 });
  }

  const roxpay = creaRoxPayClient();
  try {
    await roxpay.sincronizzaConsenso(userRef);
    const conti = await roxpay.listaConti(userRef);
    if (conti.length === 0) {
      // "NoDataYet": lo snapshot non è pronto — il chiamante può riprovare
      return NextResponse.json({ inAttesa: true, conti: [] }, { status: 202 });
    }

    for (const conto of conti) {
      await db
        .insert(contiBancari)
        .values({
          aziendaId,
          iban: conto.iban,
          nomeBanca: conto.nomeBanca,
          consensoId: userRef,
        })
        .onConflictDoUpdate({
          target: [contiBancari.aziendaId, contiBancari.iban],
          set: { consensoId: userRef, nomeBanca: conto.nomeBanca },
        });
    }
    return NextResponse.json({ inAttesa: false, conti });
  } catch (e) {
    return NextResponse.json({ errore: (e as Error).message }, { status: 502 });
  }
}
