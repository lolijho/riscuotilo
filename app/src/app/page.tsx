// Dashboard insoluti: la schermata "entri e capisci subito cosa devi fare".
// MVP single-tenant: usa la prima azienda presente (creata dal seed);
// l'autenticazione multi-azienda arriva nella fase successiva.

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { fatture } from '@/lib/db/schema';
import { euro } from '@/lib/tipi';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const azienda = await db.query.aziende.findFirst();
  if (!azienda) {
    return (
      <main>
        <h1>Benvenuto su Riscuotilo</h1>
        <p className="sub">Nessuna azienda configurata: esegui <code>npm run db:seed</code> per i dati demo.</p>
      </main>
    );
  }

  const lista = await db.query.fatture.findMany({ where: eq(fatture.aziendaId, azienda.id) });

  const somma = (filtro: (s: string) => boolean) =>
    lista.filter((f) => filtro(f.stato)).reduce((t, f) => t + f.importoTotaleCent, 0);

  const emesse = lista.reduce((t, f) => t + f.importoTotaleCent, 0);
  const incassate = lista.reduce((t, f) => t + f.importoIncassatoCent, 0);
  const scadute = somma((s) => s === 'SCADUTA');
  const inSollecito = somma((s) => s === 'IN_SOLLECITO');
  const aRischio = somma((s) => s === 'A_RISCHIO');

  const daFare = lista
    .filter((f) => ['SCADUTA', 'IN_SOLLECITO', 'A_RISCHIO', 'PARZIALE'].includes(f.stato))
    .sort((a, b) => a.dataScadenza.getTime() - b.dataScadenza.getTime());

  return (
    <main>
      <h1>{azienda.ragioneSociale}</h1>
      <p className="sub">I tuoi incassi, a colpo d&apos;occhio.</p>

      <div className="tiles">
        <div className="tile"><div className="etichetta">Fatture emesse</div><div className="valore">{euro(emesse)}</div></div>
        <div className="tile"><div className="etichetta">Incassate</div><div className="valore">{euro(incassate)}</div></div>
        <div className="tile"><div className="etichetta">Scadute</div><div className="valore">{euro(scadute)}</div></div>
        <div className="tile"><div className="etichetta">In sollecito</div><div className="valore">{euro(inSollecito)}</div></div>
        <div className="tile"><div className="etichetta">A rischio</div><div className="valore">{euro(aRischio)}</div></div>
      </div>

      <h2 style={{ fontSize: '1.15rem', marginBottom: 12 }}>Da incassare adesso</h2>
      {daFare.length === 0 ? (
        <div className="vuoto">Nessuna fattura scaduta. Ottimo lavoro. 🎉</div>
      ) : (
        <table>
          <thead>
            <tr><th>Fattura</th><th>Scadenza</th><th>Stato</th><th style={{ textAlign: 'right' }}>Residuo</th></tr>
          </thead>
          <tbody>
            {daFare.map((f) => (
              <tr key={f.id}>
                <td>n. {f.numero}</td>
                <td>{f.dataScadenza.toLocaleDateString('it-IT')}</td>
                <td><span className={`badge b-${f.stato}`}>{f.stato.replaceAll('_', ' ')}</span></td>
                <td className="num">{euro(f.importoTotaleCent - f.importoIncassatoCent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
