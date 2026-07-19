// Client RoxPay simulato: permette di sviluppare e provare tutta l'app
// (riconciliazione, dashboard, solleciti) senza credenziali reali.
// Genera movimenti plausibili coerenti con le fatture demo del seed.

import type {
  ConsensoAis,
  ContoRoxPay,
  EsitoBonificoPisp,
  EsitoCheckIban,
  MovimentoRoxPay,
  RichiestaBonificoPisp,
  RoxPayClient,
} from './types';

export class RoxPayMockClient implements RoxPayClient {
  async creaConsensoAis(iban: string, urlRitorno: string): Promise<ConsensoAis> {
    return {
      consensoId: `mock-consenso-${iban.slice(-4)}`,
      urlAutorizzazione: `${urlRitorno}?mock=1`,
      scadenza: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    };
  }

  async listaConti(_consensoId: string): Promise<ContoRoxPay[]> {
    return [{ iban: 'IT60X0542811101000000123456', nomeBanca: 'Banca Demo' }];
  }

  async listaMovimenti(_consensoId: string, _iban: string, dal: Date): Promise<MovimentoRoxPay[]> {
    // Movimenti fissi e ripetibili: gli id esterni stabili fanno sì che
    // sincronizzazioni ripetute non creino duplicati.
    const base = new Date(dal);
    const giorno = (n: number) => new Date(base.getTime() + n * 24 * 60 * 60 * 1000);
    return [
      {
        idEsterno: 'mock-mov-001',
        dataContabile: giorno(1),
        importoCent: 150000,
        valuta: 'EUR',
        causale: 'Saldo fattura 2026/001',
        controparte: 'Rossi Impianti SRL',
        ibanControparte: 'IT12A0300203280123456789012',
      },
      {
        idEsterno: 'mock-mov-002',
        dataContabile: giorno(3),
        importoCent: 60000,
        valuta: 'EUR',
        causale: 'Acconto ft 2026/002',
        controparte: 'Bianchi Costruzioni',
        ibanControparte: 'IT98B0300203280987654321098',
      },
      {
        idEsterno: 'mock-mov-003',
        dataContabile: giorno(4),
        importoCent: -25000,
        valuta: 'EUR',
        causale: 'Pagamento fornitore',
        controparte: 'Fornitore Estero',
        ibanControparte: null,
      },
    ];
  }

  async avviaBonifico(richiesta: RichiestaBonificoPisp): Promise<EsitoBonificoPisp> {
    return {
      idOperazione: `mock-pisp-${richiesta.importoCent}`,
      urlAutorizzazione: 'https://example.com/mock-autorizzazione-bonifico',
    };
  }

  async checkIban(_iban: string, _denominazione: string): Promise<EsitoCheckIban> {
    return { valido: true, intestatarioCorrisponde: true, dettaglio: 'mock' };
  }
}
