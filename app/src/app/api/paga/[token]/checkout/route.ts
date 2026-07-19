// POST /api/paga/[token]/checkout  (form: metodo=CARTA|BONIFICO_OB)
// Il debitore sceglie il metodo sulla pagina /paga/[token]: qui creiamo il
// pagamento su RoxPay e lo reindirizziamo (303) al checkout hosted (carta)
// o alla pagina della sua banca (bonifico PISP).
// L'esito arriva poi sul webhook RoxPay con TransactionId = token del link.

import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { linkPagamenti } from '@/lib/db/schema';
import { creaRoxPayClient } from '@/lib/roxpay/client';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const form = await req.formData();
  const metodo = form.get('metodo');

  const link = await db.query.linkPagamenti.findFirst({
    where: eq(linkPagamenti.token, token),
    with: { fattura: { with: { azienda: true } } },
  });
  if (!link || link.stato !== 'ATTIVO') {
    return NextResponse.json({ errore: 'link non valido o non attivo' }, { status: 404 });
  }
  if (typeof metodo !== 'string' || !link.metodiAbilitati.split(',').includes(metodo)) {
    return NextResponse.json({ errore: 'metodo non abilitato per questo link' }, { status: 400 });
  }

  const f = link.fattura;
  const residuoCent = f.importoTotaleCent - f.importoIncassatoCent;
  if (residuoCent <= 0) return NextResponse.json({ errore: 'fattura già saldata' }, { status: 409 });

  const urlBase = process.env.URL_PUBBLICO ?? 'http://localhost:3000';
  const urlPagina = `${urlBase}/paga/${token}`;
  const causale = `Fattura ${f.numero} — ${f.azienda.ragioneSociale}`;
  const roxpay = creaRoxPayClient();

  try {
    if (metodo === 'CARTA') {
      const esito = await roxpay.creaLinkPagamentoCarta({
        importoCent: residuoCent,
        causale,
        transactionId: token,
        urlOk: `${urlPagina}?esito=ok`,
        urlKo: `${urlPagina}?esito=ko`,
        urlAnnullo: urlPagina,
      });
      return NextResponse.redirect(esito.url, 303);
    }

    if (metodo === 'BONIFICO_OB') {
      const esito = await roxpay.avviaBonifico({
        importoCent: residuoCent,
        causale,
        urlRitornoOk: `${urlPagina}?esito=ok`,
        urlRitornoKo: `${urlPagina}?esito=ko`,
      });
      return NextResponse.redirect(esito.urlAutorizzazione, 303);
    }

    // SDD / PAY_LATER / ACCONTO: fase 2 (mandato SDD e piani rate)
    return NextResponse.json({ errore: `metodo ${metodo} non ancora disponibile` }, { status: 501 });
  } catch (e) {
    return NextResponse.json({ errore: (e as Error).message }, { status: 502 });
  }
}
