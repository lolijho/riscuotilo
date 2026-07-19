// Client RoxPay simulato: permette di sviluppare e provare tutta l'app
// (riconciliazione, dashboard, solleciti, checkout) senza credenziali reali.
// Genera movimenti plausibili coerenti con le fatture demo del seed.

import type {
  ConsensoAis,
  ContoRoxPay,
  DatiTitolareAis,
  EsitoBonificoPisp,
  EsitoCheckIban,
  EsitoLinkCarta,
  EsitoSdd,
  MovimentoRoxPay,
  RichiestaBonificoPisp,
  RichiestaLinkCarta,
  RichiestaSdd,
  RoxPayClient,
} from './types';

export class RoxPayMockClient implements RoxPayClient {
  async creaConsensoAis(titolare: DatiTitolareAis, urlOk: string, _urlKo: string): Promise<ConsensoAis> {
    return {
      userRef: `mock-psu-${titolare.cognome.toLowerCase()}`,
      urlAutorizzazione: `${urlOk}?mock=1`,
    };
  }

  async sincronizzaConsenso(_userRef: string): Promise<void> {}

  async listaConti(_userRef: string): Promise<ContoRoxPay[]> {
    return [{ iban: 'IT60X0542811101000000123456', nomeBanca: 'Banca Demo', saldoCent: 1234500 }];
  }

  async listaMovimenti(_userRef: string, _iban: string, dal: Date): Promise<MovimentoRoxPay[]> {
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
      codicePagamento: `mock-pisp-${richiesta.importoCent}`,
      urlAutorizzazione: `${richiesta.urlRitornoOk}?mock-bonifico=1`,
    };
  }

  async creaLinkPagamentoCarta(richiesta: RichiestaLinkCarta): Promise<EsitoLinkCarta> {
    return { url: `${richiesta.urlOk}?mock-carta=1&tid=${encodeURIComponent(richiesta.transactionId)}` };
  }

  async addebitoSdd(richiesta: RichiestaSdd): Promise<EsitoSdd> {
    return { idOperazione: `mock-sdd-${richiesta.importoCent}` };
  }

  async checkIban(_iban: string, _denominazione: string): Promise<EsitoCheckIban> {
    return { valido: true, intestatarioCorrisponde: true, dettaglio: 'MATCH' };
  }
}
