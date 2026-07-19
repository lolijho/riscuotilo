// Pagina pubblica "Paga ora" raggiunta dal link nei solleciti.
// I metodi si attivano con l'integrazione RoxPay reale (PISP, carta, SDD,
// Pay Later); per ora la pagina mostra fattura, residuo e opzioni.

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { linkPagamenti } from '@/lib/db/schema';
import { euro } from '@/lib/tipi';

export const dynamic = 'force-dynamic';

const ETICHETTE: Record<string, { nome: string; nota: string }> = {
  CARTA: { nome: '💳 Carta', nota: 'Paga subito con carta di credito o debito' },
  BONIFICO_OB: { nome: '🏦 Bonifico immediato', nota: 'Autorizzi il bonifico dalla tua banca (open banking)' },
  SDD: { nome: '📄 Addebito SDD', nota: 'Addebito diretto sul tuo conto' },
  PAY_LATER: { nome: '📅 Paga a rate', nota: '3 o 6 rate, oppure acconto ora e saldo dopo' },
  ACCONTO: { nome: '🪙 Acconto', nota: 'Paga una parte adesso' },
};

export default async function Paga({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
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
        {pagata ? (
          <p>✅ Questa fattura risulta già saldata. Grazie!</p>
        ) : (
          <div className="metodi">
            {link.metodiAbilitati.split(',').map((m) => {
              const info = ETICHETTE[m.trim()];
              if (!info) return null;
              return (
                <div className="metodo" key={m}>
                  {info.nome}
                  <small>{info.nota}</small>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
