// Contratto dell'integrazione RoxPay. Tutta l'app parla SOLO con questa
// interfaccia: quando arriva il manuale RoxPay si implementa
// RoxPayHttpClient (client.ts) senza toccare il resto del codice.
//
// Servizi coperti (dalla proposta RoxPay):
// - AIS: lettura conti e movimenti (€0,10 a verifica, 4 sync/giorno)
// - PISP: bonifico open banking da link di pagamento
// - SDD: mandati e addebiti ricorrenti
// - Check IBAN / VOP: verifica intestatario conto

export interface ContoRoxPay {
  iban: string;
  nomeBanca: string | null;
}

export interface MovimentoRoxPay {
  idEsterno: string;      // id univoco del movimento lato RoxPay/banca
  dataContabile: Date;
  importoCent: number;    // positivo = accredito, negativo = addebito
  valuta: string;
  causale: string | null;
  controparte: string | null;
  ibanControparte: string | null;
}

export interface ConsensoAis {
  consensoId: string;
  urlAutorizzazione: string; // dove reindirizzare il cliente per autorizzare la banca
  scadenza: Date | null;
}

export interface EsitoCheckIban {
  valido: boolean;
  intestatarioCorrisponde: boolean | null; // VOP: null se la banca non lo espone
  dettaglio: string | null;
}

export interface RichiestaBonificoPisp {
  ibanBeneficiario: string;
  beneficiario: string;
  importoCent: number;
  causale: string;
}

export interface EsitoBonificoPisp {
  idOperazione: string;
  urlAutorizzazione: string; // il debitore autorizza il bonifico dalla sua banca
}

export interface RoxPayClient {
  // AIS
  creaConsensoAis(iban: string, urlRitorno: string): Promise<ConsensoAis>;
  listaConti(consensoId: string): Promise<ContoRoxPay[]>;
  listaMovimenti(consensoId: string, iban: string, dal: Date): Promise<MovimentoRoxPay[]>;

  // PISP
  avviaBonifico(richiesta: RichiestaBonificoPisp): Promise<EsitoBonificoPisp>;

  // Check IBAN / VOP
  checkIban(iban: string, denominazione: string): Promise<EsitoCheckIban>;
}
