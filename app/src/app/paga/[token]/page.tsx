// Pagina pubblica "Paga ora" raggiunta dal link nei solleciti.
// Carta e bonifico open banking sono attivi (POST al checkout che
// reindirizza a RoxPay); SDD e Pay Later arrivano in fase 2.

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { linkPagamenti } from '@/lib/db/schema';
import { euro } from '@/lib/tipi';

export const dynamic = 'force-dynamic';

const METODI_ATTIVI: Record<string, { nome: string; nota: string }> = {
  CARTA: { nome: '💳 Carta', nota: 'Paga subito con carta di credito o debito' },
  BONIFICO_OB: { nome: '🏦 Bonifico immediato', nota: 'Autorizzi il bonifico dalla tua banca (open banking)' },
};

const METODI_FUTURI: Record<string, { nome: string; nota: string }> = {
  SDD: { nome: '📄 Addebito SDD', nota: 'Addebito diretto sul tuo conto — a breve' },
  PAY_LATER: { nome: '📅 Paga a rate', nota: '3 o 6 rate, oppure acconto ora e saldo dopo — a breve' },
  ACCONTO: { nome: '🪙 Acconto', nota: 'Paga una parte adesso — a breve' },
};

export default async function Paga({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ esito?: string }>;
}) {
  const { token } = await params;
  const { esito } = await searchParams;

  const link = await db.query.linkPagamenti.findFirst({
    where: eq(linkPagamenti.token, token),
    with: { fattura: { with: { azienda: true } } },
  });

  if (!link) {
    return (
      <main>
        <div className="paga-card">
          <h1>Link non valido</h1>
          <p className="sub">Questo link di pagamento non esiste o è stato annullato.</p>
        </div>
      </main>
    );
  }

  const f = link.fattura;
  const residuo = f.importoTotaleCent - f.importoIncassatoCent;
  const pagata = residuo <= 0 || link.stato === 'PAGATO';

  return (
    <main>
      <div className="paga-card">
        <h1>Fattura n. {f.numero}</h1>
        <p className="sub">da {f.azienda.ragioneSociale}</p>
        <div className="paga-importo">{euro(Math.max(residuo, 0))}</div>

        {esito === 'ok' && !pagata && (
          <p style={{ marginBottom: 16 }}>
            ⏳ Pagamento avviato: appena la banca conferma, la fattura risulterà saldata.
          </p>
        )}
        {esito === 'ko' && <p style={{ marginBottom: 16 }}>⚠️ Il pagamento non è andato a buon fine. Riprova.</p>}

        {pagata ? (
          <p>✅ Questa fattura risulta già saldata. Grazie!</p>
        ) : (
          <div className="metodi">
            {link.metodiAbilitati.split(',').map((m) => {
              const metodo = m.trim();
              const attivo = METODI_ATTIVI[metodo];
              if (attivo) {
                return (
                  <form key={metodo} method="post" action={`/api/paga/${token}/checkout`}>
                    <input type="hidden" name="metodo" value={metodo} />
                    <button className="metodo" type="submit" style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
                      {attivo.nome}
                      <small>{attivo.nota}</small>
                    </button>
                  </form>
                );
              }
              const futuro = METODI_FUTURI[metodo];
              if (!futuro) return null;
              return (
                <div className="metodo" key={metodo} style={{ opacity: 0.55 }}>
                  {futuro.nome}
                  <small>{futuro.nota}</small>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
