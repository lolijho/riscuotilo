// Solleciti: template dei messaggi e invio tramite provider email.
// EMAIL_MODE=console logga il messaggio (sviluppo); l'invio reale
// (SMTP/Resend/SendGrid) si aggiunge implementando EmailProvider.

import { eq } from 'drizzle-orm';
import { db } from './db';
import { fatture, solleciti } from './db/schema';
import { euro, type TipoSollecito } from './tipi';

export interface EmailProvider {
  invia(a: string, oggetto: string, corpo: string): Promise<void>;
}

class ConsoleEmailProvider implements EmailProvider {
  async invia(a: string, oggetto: string, corpo: string): Promise<void> {
    console.log(`[email → ${a}] ${oggetto}\n${corpo}`);
  }
}

function creaEmailProvider(): EmailProvider {
  // Un provider reale si seleziona qui in base a EMAIL_MODE.
  return new ConsoleEmailProvider();
}

interface DatiSollecito {
  numero: string;
  dataEmissione: Date;
  residuoCent: number;
  urlPagamento: string | null;
  denominazioneCliente: string;
}

function dataIt(d: Date): string {
  return d.toLocaleDateString('it-IT');
}

export function testoSollecito(tipo: TipoSollecito, dati: DatiSollecito): { oggetto: string; corpo: string } {
  const riga = dati.urlPagamento
    ? `Può saldarla comodamente da questo link: ${dati.urlPagamento}`
    : `La preghiamo di provvedere al saldo con bonifico bancario.`;

  switch (tipo) {
    case 'EMAIL_GENTILE':
      return {
        oggetto: `Promemoria fattura n. ${dati.numero}`,
        corpo:
          `Gentile cliente, risulta ancora aperta la fattura n. ${dati.numero} ` +
          `del ${dataIt(dati.dataEmissione)} per ${euro(dati.residuoCent)}. ${riga}\n\n` +
          `Se ha già provveduto al pagamento, la preghiamo di ignorare questo messaggio.`,
      };
    case 'EMAIL_FORMALE':
      return {
        oggetto: `Sollecito di pagamento — fattura n. ${dati.numero}`,
        corpo:
          `Spett.le ${dati.denominazioneCliente},\n\n` +
          `nonostante il precedente promemoria, la fattura n. ${dati.numero} ` +
          `del ${dataIt(dati.dataEmissione)} risulta insoluta per ${euro(dati.residuoCent)}. ` +
          `La invitiamo a regolarizzare la posizione entro 7 giorni. ${riga}`,
      };
    case 'SMS':
    case 'WHATSAPP':
      return {
        oggetto: '',
        corpo:
          `Promemoria: la fattura n. ${dati.numero} di ${euro(dati.residuoCent)} ` +
          `risulta da saldare.` + (dati.urlPagamento ? ` Paga qui: ${dati.urlPagamento}` : ''),
      };
  }
}

export async function inviaSollecito(fatturaId: string, tipo: TipoSollecito): Promise<void> {
  const fattura = await db.query.fatture.findFirst({
    where: eq(fatture.id, fatturaId),
    with: { cliente: true, linkPagamento: true },
  });
  if (!fattura) throw new Error(`fattura ${fatturaId} non trovata`);

  const urlBase = process.env.URL_PUBBLICO ?? 'http://localhost:3000';
  const { oggetto, corpo } = testoSollecito(tipo, {
    numero: fattura.numero,
    dataEmissione: fattura.dataEmissione,
    residuoCent: fattura.importoTotaleCent - fattura.importoIncassatoCent,
    urlPagamento: fattura.linkPagamento ? `${urlBase}/paga/${fattura.linkPagamento.token}` : null,
    denominazioneCliente: fattura.cliente.denominazione,
  });

  let esito = 'INVIATO';
  if (tipo === 'EMAIL_GENTILE' || tipo === 'EMAIL_FORMALE') {
    if (!fattura.cliente.email) {
      esito = 'ERRORE';
    } else {
      await creaEmailProvider().invia(fattura.cliente.email, oggetto, corpo);
    }
  } else {
    // SMS/WhatsApp: provider da integrare (fase 2) — registriamo comunque
    // il sollecito così la timeline della fattura resta completa.
    esito = 'ERRORE';
  }

  await db.insert(solleciti).values({ fatturaId, tipo, esito, contenuto: corpo });

  if (esito === 'INVIATO' && fattura.stato === 'SCADUTA') {
    await db.update(fatture).set({ stato: 'IN_SOLLECITO' }).where(eq(fatture.id, fatturaId));
  }
}
