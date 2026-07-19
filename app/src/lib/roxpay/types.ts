// Contratto dell'integrazione RoxPay (API v4). Tutta l'app parla SOLO con
// questa interfaccia; le implementazioni sono in client.ts (HTTP reale,
// sandbox/produzione) e mock.ts (sviluppo senza credenziali).
//
// Servizi usati (manuale RoxPay v4):
// - AIS (PSD2/Fabrick): consenso PSU + snapshot conti/movimenti — 4 sync/giorno
// - PIS (PSD2/Fabrick): bonifico open banking con redirect al pagatore
// - Payments: link di checkout hosted (carta) e SEPA Direct Debit
// - Iban Check / VoP: verifica intestatario conto
//
// Regole d'oro rispettate qui: importi SEMPRE in centesimi; AIS/PIS parlano
// snake_case, il resto PascalCase (il casing vive solo dentro client.ts).

// --- AIS ---

// Il consenso AIS è legato a una PERSONA (PSU: il titolare del conto),
// non a un IBAN. flow "standard" = consenso long-lived (serve per le 4
// sincronizzazioni al giorno) e richiede il codice fiscale.
export interface DatiTitolareAis {
  nome: string;
  cognome: string;
  email: string;
  dataNascita: string; // YYYY-MM-DD
  luogoNascita: string;
  codiceFiscale?: string;
  flow?: 'lite' | 'standard';
}

export interface ConsensoAis {
  userRef: string; // riferimento PSU RoxPay: va salvato sul conto
  urlAutorizzazione: string; // dove reindirizzare il cliente per autorizzare la banca
}

export interface ContoRoxPay {
  iban: string;
  nomeBanca: string | null;
  saldoCent: number | null;
}

export interface MovimentoRoxPay {
  idEsterno: string; // id univoco del movimento lato RoxPay/banca
  dataContabile: Date;
  importoCent: number; // positivo = accredito, negativo = addebito
  valuta: string;
  causale: string | null;
  controparte: string | null;
  ibanControparte: string | null;
}

// --- PIS (bonifico open banking) ---

export interface RichiestaBonificoPisp {
  importoCent: number;
  causale: string;
  urlRitornoOk: string;
  urlRitornoKo: string;
  // id dell'IBAN creditore registrato su RoxPay (GET /pis/ibans);
  // se omesso RoxPay usa il default della company
  creditorIbanId?: number;
}

export interface EsitoBonificoPisp {
  codicePagamento: string;
  urlAutorizzazione: string; // il debitore autorizza il bonifico dalla sua banca
}

// --- Payment link (checkout hosted, carta) ---

export interface RichiestaLinkCarta {
  importoCent: number;
  causale: string;
  transactionId: string; // NOSTRO id (token del link pagamento) per riconoscere i webhook
  urlOk: string;
  urlKo: string;
  urlAnnullo: string;
}

export interface EsitoLinkCarta {
  url: string;
}

// --- SEPA Direct Debit ---

export interface RichiestaSdd {
  importoCent: number;
  ibanDebitore: string;
  nomeDebitore: string;
  descrizione: string;
  transactionId?: string;
}

export interface EsitoSdd {
  idOperazione: string | null;
}

// --- Check IBAN / VoP ---

export interface EsitoCheckIban {
  valido: boolean;
  // VoP: true = MATCH/CMTC, false = NMTC, null = NOAP (banca non aderente)
  intestatarioCorrisponde: boolean | null;
  dettaglio: string | null;
}

export interface RoxPayClient {
  // AIS
  creaConsensoAis(titolare: DatiTitolareAis, urlOk: string, urlKo: string): Promise<ConsensoAis>;
  sincronizzaConsenso(userRef: string): Promise<void>;
  listaConti(userRef: string): Promise<ContoRoxPay[]>;
  listaMovimenti(userRef: string, iban: string, dal: Date): Promise<MovimentoRoxPay[]>;

  // Incassi
  avviaBonifico(richiesta: RichiestaBonificoPisp): Promise<EsitoBonificoPisp>;
  creaLinkPagamentoCarta(richiesta: RichiestaLinkCarta): Promise<EsitoLinkCarta>;
  addebitoSdd(richiesta: RichiestaSdd): Promise<EsitoSdd>;

  // Verifiche
  checkIban(iban: string, denominazione: string): Promise<EsitoCheckIban>;
}
