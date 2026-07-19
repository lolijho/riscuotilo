// Parser FatturaPA: estrae dal file XML della fattura elettronica i dati
// minimi che servono a Riscuotilo (numero, date, importo, cliente).
// Gestisce sia il tracciato con namespace (p:FatturaElettronica) sia senza.

import { XMLParser } from 'fast-xml-parser';

export interface FatturaEstratta {
  numero: string;
  dataEmissione: Date;
  dataScadenza: Date;
  importoTotaleCent: number;
  cliente: {
    denominazione: string;
    partitaIva: string | null;
    codiceFiscale: string | null;
  };
}

function primo<T>(x: T | T[] | undefined): T | undefined {
  return Array.isArray(x) ? x[0] : x;
}

export function parseFatturaPA(xml: string): FatturaEstratta {
  const parser = new XMLParser({
    ignoreAttributes: true,
    removeNSPrefix: true,
    parseTagValue: false,
  });
  const doc = parser.parse(xml);

  const radice = doc.FatturaElettronica;
  if (!radice) throw new Error('XML non riconosciuto: manca FatturaElettronica');

  const header = radice.FatturaElettronicaHeader;
  const body = primo(radice.FatturaElettronicaBody);
  if (!header || !body) throw new Error('XML incompleto: header o body mancanti');

  const datiGenerali = body.DatiGenerali?.DatiGeneraliDocumento;
  if (!datiGenerali) throw new Error('XML incompleto: DatiGeneraliDocumento mancante');

  const numero = String(datiGenerali.Numero);
  const dataEmissione = new Date(String(datiGenerali.Data));

  const importoTotale = parseFloat(String(datiGenerali.ImportoTotaleDocumento ?? '0'));
  const importoTotaleCent = Math.round(importoTotale * 100);

  // Scadenza: da DatiPagamento se presente, altrimenti 30 giorni dall'emissione.
  const dettaglioPagamento = primo(primo(body.DatiPagamento)?.DettaglioPagamento);
  const scadenzaRaw = dettaglioPagamento?.DataScadenzaPagamento;
  const dataScadenza = scadenzaRaw
    ? new Date(String(scadenzaRaw))
    : new Date(dataEmissione.getTime() + 30 * 24 * 60 * 60 * 1000);

  const cessionario = header.CessionarioCommittente?.DatiAnagrafici;
  const anagrafica = cessionario?.Anagrafica;
  const denominazione =
    anagrafica?.Denominazione ??
    [anagrafica?.Nome, anagrafica?.Cognome].filter(Boolean).join(' ');
  if (!denominazione) throw new Error('XML incompleto: cliente senza denominazione');

  return {
    numero,
    dataEmissione,
    dataScadenza,
    importoTotaleCent,
    cliente: {
      denominazione: String(denominazione),
      partitaIva: cessionario?.IdFiscaleIVA?.IdCodice
        ? String(cessionario.IdFiscaleIVA.IdCodice)
        : null,
      codiceFiscale: cessionario?.CodiceFiscale ? String(cessionario.CodiceFiscale) : null,
    },
  };
}
