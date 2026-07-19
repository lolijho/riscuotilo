// Client RoxPay API v4 reale (manuale: docs/ROXPAY_V4 — OpenAPI su
// https://app.roxpay.eu/api/v4/docs/openapi).
//
// - Auth: JWT Bearer 12h da POST /api/v4/auth/token, cache in memoria,
//   refresh automatico su 401 (una sola volta per chiamata).
// - Risposte: Result true|false + Message — Result va controllato sempre.
// - Casing: AIS/PIS snake_case, tutto il resto PascalCase.
// - Importi sempre in centesimi, come nel nostro schema dati.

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
import { RoxPayMockClient } from './mock';

const DURATA_TOKEN_MS = 11.5 * 60 * 60 * 1000; // 12h dichiarate, margine 30'

interface RispostaRoxPay {
  Result?: boolean;
  Message?: string;
  [chiave: string]: unknown;
}

export class RoxPayHttpClient implements RoxPayClient {
  private token: string | null = null;
  private tokenScade = 0;

  constructor(
    private baseUrl: string,
    private username: string,
    private password: string,
    private companyId?: string,
  ) {}

  // --- infrastruttura ---

  private async ottieniToken(forzaRefresh = false): Promise<string> {
    if (!forzaRefresh && this.token && Date.now() < this.tokenScade) return this.token;

    const risposta = await fetch(`${this.baseUrl}/api/v4/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Username: this.username,
        Password: this.password,
        ...(this.companyId ? { CompanyId: this.companyId } : {}),
      }),
    });
    const dati = (await risposta.json().catch(() => ({}))) as RispostaRoxPay;
    const bearer = dati.BearerToken;
    if (!risposta.ok || typeof bearer !== 'string' || !bearer) {
      throw new Error(`RoxPay auth: HTTP ${risposta.status} — ${dati.Message ?? 'nessun BearerToken'}`);
    }
    this.token = bearer;
    this.tokenScade = Date.now() + DURATA_TOKEN_MS;
    return bearer;
  }

  private async chiama(
    metodo: 'GET' | 'POST' | 'PUT' | 'DELETE',
    percorso: string,
    body?: unknown,
    riprovaSu401 = true,
  ): Promise<RispostaRoxPay> {
    const token = await this.ottieniToken();
    const risposta = await fetch(`${this.baseUrl}${percorso}`, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    if (risposta.status === 401 && riprovaSu401) {
      await this.ottieniToken(true);
      return this.chiama(metodo, percorso, body, false);
    }

    const dati = (await risposta.json().catch(() => ({}))) as RispostaRoxPay;
    if (!risposta.ok) {
      const errori = dati.Errors ? ` ${JSON.stringify(dati.Errors)}` : '';
      throw new Error(`RoxPay ${percorso}: HTTP ${risposta.status} — ${dati.Message ?? ''}${errori}`);
    }
    return dati;
  }

  // Le risposte AIS/snapshot arrivano da Fabrick e il casing può variare:
  // questi helper leggono il primo campo presente tra i nomi candidati.
  private static campo(oggetto: unknown, ...nomi: string[]): unknown {
    if (typeof oggetto !== 'object' || oggetto === null) return undefined;
    const record = oggetto as Record<string, unknown>;
    for (const nome of nomi) {
      if (record[nome] !== undefined && record[nome] !== null) return record[nome];
    }
    return undefined;
  }

  private static testo(oggetto: unknown, ...nomi: string[]): string | null {
    const valore = RoxPayHttpClient.campo(oggetto, ...nomi);
    return valore === undefined ? null : String(valore);
  }

  // --- AIS ---

  async creaConsensoAis(titolare: DatiTitolareAis, urlOk: string, urlKo: string): Promise<ConsensoAis> {
    const flow = titolare.flow ?? 'standard';
    if (flow === 'standard' && !titolare.codiceFiscale) {
      throw new Error('RoxPay AIS: il flow "standard" (consenso long-lived) richiede il codice fiscale');
    }

    const dati = await this.chiama('POST', '/api/v4/ais/consent', {
      first_name: titolare.nome,
      last_name: titolare.cognome,
      email: titolare.email,
      birth_date: titolare.dataNascita,
      birth_place: titolare.luogoNascita,
      flow,
      ...(titolare.codiceFiscale ? { fiscal_code: titolare.codiceFiscale } : {}),
      redirect_url_success: urlOk,
      redirect_url_failure: urlKo,
    });

    const urlAutorizzazione = RoxPayHttpClient.testo(dati, 'ConsentUrl', 'consent_url');
    const userRef = RoxPayHttpClient.testo(dati, 'UserRef', 'user_ref');
    if (dati.Result === false || !urlAutorizzazione || !userRef) {
      throw new Error(`RoxPay AIS consent fallito: ${dati.Message ?? 'risposta senza ConsentUrl/UserRef'}`);
    }
    return { userRef, urlAutorizzazione };
  }

  async sincronizzaConsenso(userRef: string): Promise<void> {
    // Body vuoto da manuale; va chiamata al ritorno dalla banca e prima
    // di leggere lo snapshot nelle sincronizzazioni periodiche.
    await this.chiama('POST', `/api/v4/ais/users/${encodeURIComponent(userRef)}/sync`, {});
  }

  private async snapshot(userRef: string): Promise<RispostaRoxPay | null> {
    const dati = await this.chiama('GET', `/api/v4/ais/users/${encodeURIComponent(userRef)}/snapshots`);
    // "NoDataYet" non è un errore: lo snapshot non è ancora pronto.
    if (dati.Result === false) {
      if ((dati.Message ?? '').includes('NoDataYet')) return null;
      throw new Error(`RoxPay AIS snapshot: ${dati.Message ?? 'Result false'}`);
    }
    return dati;
  }

  private static contiDaSnapshot(snapshot: RispostaRoxPay): unknown[] {
    const contenitore =
      RoxPayHttpClient.campo(snapshot, 'Accounts', 'accounts') ??
      RoxPayHttpClient.campo(
        RoxPayHttpClient.campo(snapshot, 'Data', 'data', 'Snapshot', 'snapshot') ?? {},
        'Accounts',
        'accounts',
      );
    return Array.isArray(contenitore) ? contenitore : [];
  }

  async listaConti(userRef: string): Promise<ContoRoxPay[]> {
    const snapshot = await this.snapshot(userRef);
    if (!snapshot) return [];
    return RoxPayHttpClient.contiDaSnapshot(snapshot).flatMap((conto) => {
      const iban = RoxPayHttpClient.testo(conto, 'Iban', 'iban');
      if (!iban) return [];
      const saldo = RoxPayHttpClient.campo(conto, 'BalanceAmount', 'balance', 'Balance', 'available_balance');
      return [{
        iban,
        nomeBanca: RoxPayHttpClient.testo(conto, 'BankName', 'bank_name', 'aspsp_name', 'name'),
        saldoCent: typeof saldo === 'number' ? Math.round(saldo) : null,
      }];
    });
  }

  async listaMovimenti(userRef: string, iban: string, dal: Date): Promise<MovimentoRoxPay[]> {
    const snapshot = await this.snapshot(userRef);
    if (!snapshot) return [];

    const conti = RoxPayHttpClient.contiDaSnapshot(snapshot);
    const conto =
      conti.find((c) => RoxPayHttpClient.testo(c, 'Iban', 'iban') === iban) ??
      (conti.length === 1 ? conti[0] : undefined);
    if (!conto) return [];

    const transazioni = RoxPayHttpClient.campo(conto, 'Transactions', 'transactions', 'Movements', 'movements');
    if (!Array.isArray(transazioni)) return [];

    const movimenti: MovimentoRoxPay[] = [];
    for (const [indice, t] of transazioni.entries()) {
      const dataRaw = RoxPayHttpClient.testo(t, 'BookingDate', 'booking_date', 'Date', 'date', 'accounting_date');
      const data = dataRaw ? new Date(dataRaw) : null;
      if (!data || Number.isNaN(data.getTime()) || data < dal) continue;

      // Regola d'oro n.1 del manuale: importi in minor units (centesimi).
      const importoRaw = RoxPayHttpClient.campo(t, 'Amount', 'amount');
      const importoCent = typeof importoRaw === 'number' ? Math.round(importoRaw) : Number(importoRaw);
      if (!Number.isFinite(importoCent)) continue;

      movimenti.push({
        idEsterno:
          RoxPayHttpClient.testo(t, 'TransactionId', 'transaction_id', 'Id', 'id', 'reference') ??
          // fallback deterministico se la banca non espone un id
          `${iban}-${dataRaw}-${importoCent}-${indice}`,
        dataContabile: data,
        importoCent,
        valuta: RoxPayHttpClient.testo(t, 'Currency', 'currency') ?? 'EUR',
        causale: RoxPayHttpClient.testo(t, 'Description', 'description', 'remittance_information', 'Purpose', 'purpose'),
        controparte: RoxPayHttpClient.testo(t, 'CounterpartName', 'counterpart_name', 'creditor_name', 'debtor_name'),
        ibanControparte: RoxPayHttpClient.testo(t, 'CounterpartIban', 'counterpart_iban', 'creditor_iban', 'debtor_iban'),
      });
    }
    return movimenti;
  }

  // --- PIS (bonifico open banking) ---

  async avviaBonifico(richiesta: RichiestaBonificoPisp): Promise<EsitoBonificoPisp> {
    // Prerequisiti (una tantum, via dashboard o API): affiliazione PISP_IN
    // ACCEPTED e IBAN creditore synced — verificabili con GET /api/v4/pis/config.
    const dati = await this.chiama('POST', '/api/v4/pis/payments', {
      amount: richiesta.importoCent,
      description: richiesta.causale,
      transfer_reason: richiesta.causale,
      ...(richiesta.creditorIbanId !== undefined ? { creditor_iban_id: richiesta.creditorIbanId } : {}),
      redirect_url_success: richiesta.urlRitornoOk,
      redirect_url_failure: richiesta.urlRitornoKo,
    });

    const url = RoxPayHttpClient.testo(dati, 'RedirectUrl', 'redirect_url');
    if (dati.Result === false || !url) {
      throw new Error(`RoxPay PIS fallito: ${dati.Message ?? 'risposta senza RedirectUrl'}`);
    }
    return {
      codicePagamento: RoxPayHttpClient.testo(dati, 'PaymentCode', 'payment_code') ?? '',
      urlAutorizzazione: url,
    };
  }

  // --- Payment link hosted (carta) ---

  async creaLinkPagamentoCarta(richiesta: RichiestaLinkCarta): Promise<EsitoLinkCarta> {
    const dati = await this.chiama('POST', '/api/v4/payments/link', {
      Amount: richiesta.importoCent,
      Currency: 'EUR',
      Purpose: richiesta.causale,
      TransactionId: richiesta.transactionId, // ci torna nei webhook → match col nostro link
      SuccessRedirectUrl: richiesta.urlOk,
      FailureRedirectUrl: richiesta.urlKo,
      CancelRedirectUrl: richiesta.urlAnnullo,
      AutoCapture: true,
      Lang: 'it',
      SendConfirmationEmail: false,
    });

    const url =
      RoxPayHttpClient.testo(dati, 'Url', 'Link', 'PaymentUrl', 'PaymentLink', 'CheckoutUrl', 'RedirectUrl') ??
      // fallback: primo valore stringa che sembra un URL
      Object.values(dati).find((v): v is string => typeof v === 'string' && v.startsWith('http')) ??
      null;
    if (dati.Result === false || !url) {
      throw new Error(`RoxPay payment link fallito: ${dati.Message ?? 'risposta senza URL'}`);
    }
    return { url };
  }

  // --- SEPA Direct Debit ---

  async addebitoSdd(richiesta: RichiestaSdd): Promise<EsitoSdd> {
    const dati = await this.chiama('POST', '/api/v4/payments/sepa-direct', {
      Amount: richiesta.importoCent,
      Currency: 'EUR',
      DebtorIban: richiesta.ibanDebitore,
      DebtorName: richiesta.nomeDebitore,
      StatementDescription: richiesta.descrizione,
      Description: richiesta.descrizione,
      ...(richiesta.transactionId ? { TransactionId: richiesta.transactionId } : {}),
    });
    if (dati.Result === false) {
      throw new Error(`RoxPay SDD fallito: ${dati.Message ?? 'Result false'}`);
    }
    return { idOperazione: RoxPayHttpClient.testo(dati, 'TransactionId', 'transaction_id', 'Id', 'id') };
  }

  // --- Check IBAN / VoP ---

  async checkIban(iban: string, denominazione: string): Promise<EsitoCheckIban> {
    const dati = await this.chiama('POST', '/api/v4/iban-check/verify/vop', {
      Iban: iban,
      Name: denominazione,
    });
    const vop = RoxPayHttpClient.testo(dati, 'VopResult', 'vop_result');
    if (dati.Result === false || !vop) {
      return { valido: false, intestatarioCorrisponde: null, dettaglio: dati.Message ?? null };
    }
    // MATCH = corrisponde, CMTC = close match, NMTC = no match,
    // NOAP = banca non aderente al servizio (nessuna risposta possibile)
    const corrisponde = vop === 'MATCH' || vop === 'CMTC' ? true : vop === 'NMTC' ? false : null;
    return { valido: true, intestatarioCorrisponde: corrisponde, dettaglio: vop };
  }
}

// Factory unica: il resto dell'app non sa quale implementazione sta usando.
export function creaRoxPayClient(): RoxPayClient {
  if (process.env.ROXPAY_MODE === 'mock' || !process.env.ROXPAY_USERNAME) {
    return new RoxPayMockClient();
  }
  return new RoxPayHttpClient(
    process.env.ROXPAY_BASE_URL ?? 'https://sandbox.roxpay.eu',
    process.env.ROXPAY_USERNAME,
    process.env.ROXPAY_PASSWORD ?? '',
    process.env.ROXPAY_COMPANY_ID || undefined,
  );
}
