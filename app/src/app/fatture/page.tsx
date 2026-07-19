// Lista fatture con stato, cliente, link pagamento e solleciti inviati.

import { asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { fatture as tabellaFatture } from '@/lib/db/schema';
import { euro } from '@/lib/tipi';

export const dynamic = 'force-dynamic';

export default async function Fatture() {
  const azienda = await db.query.aziende.findFirst();
  if (!azienda) {
    return (
      <main>
        <h1>Fatture</h1>
        <p className="sub">Nessuna azienda configurata: esegui <code>npm run db:seed</code>.</p>
      </main>
    );
  }

  const fatture = await db.query.fatture.findMany({
    where: eq(tabellaFatture.aziendaId, azienda.id),
    with: { cliente: true, linkPagamento: true, solleciti: true },
    orderBy: [asc(tabellaFatture.dataScadenza)],
  });

  return (
    <main>
      <h1>Fatture</h1>
      <p className="sub">
        {fatture.length} fatture — caricale via <code>POST /api/fatture</code> (XML FatturaPA).
      </p>
      {fatture.length === 0 ? (
        <div className="vuoto">Nessuna fattura caricata.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Numero</th><th>Cliente</th><th>Emissione</th><th>Scadenza</th>
              <th>Stato</th><th>Solleciti</th><th>Link</th>
              <th style={{ textAlign: 'right' }}>Totale</th>
              <th style={{ textAlign: 'right' }}>Incassato</th>
            </tr>
          </thead>
          <tbody>
            {fatture.map((f) => (
              <tr key={f.id}>
                <td>{f.numero}</td>
                <td>{f.cliente.denominazione}</td>
                <td>{f.dataEmissione.toLocaleDateString('it-IT')}</td>
                <td>{f.dataScadenza.toLocaleDateString('it-IT')}</td>
                <td><span className={`badge b-${f.stato}`}>{f.stato.replaceAll('_', ' ')}</span></td>
                <td>{f.solleciti.length}</td>
                <td>{f.linkPagamento ? <a href={`/paga/${f.linkPagamento.token}`}>Paga ora</a> : '—'}</td>
                <td className="num">{euro(f.importoTotaleCent)}</td>
                <td className="num">{euro(f.importoIncassatoCent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
