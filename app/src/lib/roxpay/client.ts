// Client RoxPay reale (HTTP). Gli endpoint, i nomi dei campi e il flusso di
// autenticazione vanno completati con il MANUALE ROXPAY: ogni metodo è
// marcato con TODO(manuale-roxpay) nel punto esatto da compilare.

import type {
  ConsensoAis,
  ContoRoxPay,
  EsitoBonificoPisp,
  EsitoCheckIban,
  MovimentoRoxPay,
  RichiestaBonificoPisp,
  RoxPayClient,
} from './types';
import { RoxPayMockClient } from './mock';

export class RoxPayHttpClient implements RoxPayClient {
  constructor(
    private baseUrl: string,
    private apiKey: string,
  ) {}

  private async chiama(percorso: string, init?: RequestInit): Promise<unknown> {
    // TODO(manuale-roxpay): verificare schema di autenticazione
    // (Bearer? API key in header dedicato? OAuth client credentials?)
    const risposta = await fetch(`${this.baseUrl}${percorso}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        ...init?.headers,
      },
    });
    if (!risposta.ok) {
      throw new Error(`RoxPay ${percorso}: HTTP ${risposta.status}`);
    }
    return risposta.json();
  }

  async creaConsensoAis(_iban: string, _urlRitorno: string): Promise<ConsensoAis> {
    // TODO(manuale-roxpay): endpoint creazione consenso AIS + redirect URL
    throw new Error('RoxPayHttpClient.creaConsensoAis: da implementare con il manuale RoxPay');
  }

  async listaConti(_consensoId: string): Promise<ContoRoxPay[]> {
    // TODO(manuale-roxpay): endpoint lista conti del consenso
    throw new Error('RoxPayHttpClient.listaConti: da implementare con il manuale RoxPay');
  }

  async listaMovimenti(_consensoId: string, _iban: string, _dal: Date): Promise<MovimentoRoxPay[]> {
    // TODO(manuale-roxpay): endpoint transazioni AIS (€0,10 a verifica,
    // pianificare 4 chiamate/giorno per conto)
    throw new Error('RoxPayHttpClient.listaMovimenti: da implementare con il manuale RoxPay');
  }

  async avviaBonifico(_richiesta: RichiestaBonificoPisp): Promise<EsitoBonificoPisp> {
    // TODO(manuale-roxpay): endpoint avvio pagamento PISP
    throw new Error('RoxPayHttpClient.avviaBonifico: da implementare con il manuale RoxPay');
  }

  async checkIban(_iban: string, _denominazione: string): Promise<EsitoCheckIban> {
    // TODO(manuale-roxpay): endpoint Check IBAN / VOP
    throw new Error('RoxPayHttpClient.checkIban: da implementare con il manuale RoxPay');
  }
}

// Factory unica: il resto dell'app non sa quale implementazione sta usando.
export function creaRoxPayClient(): RoxPayClient {
  if (process.env.ROXPAY_MODE === 'mock' || !process.env.ROXPAY_BASE_URL) {
    return new RoxPayMockClient();
  }
  return new RoxPayHttpClient(process.env.ROXPAY_BASE_URL, process.env.ROXPAY_API_KEY ?? '');
}
