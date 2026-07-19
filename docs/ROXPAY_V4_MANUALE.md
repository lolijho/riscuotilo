# RoxPay API v4 — Manuale operativo per Claude Code

> Referenza compatta e "task-oriented" della **Rox Pay API v4** (OpenAPI 3.0, OAS3).
> Fonte: `https://app.roxpay.eu/api/v4/docs/openapi` — 78 path, 89 operazioni, 198 schemi.
> Scopo: essere incollato/allegato a Claude Code come contesto per integrare RoxPay in un progetto (Next.js/TypeScript, PHP/WordPress, script Python, ecc.).

---

## 0. Regole d'oro (LEGGERE PRIMA DI SCRIVERE CODICE)

1. **Tutti gli importi sono in minor units (centesimi).** `100000` = 1.000,00 EUR. `Amount: 1250` = 12,50 EUR. Non passare mai euro con la virgola.
2. **Auth = JWT Bearer, valido 12 ore.** Ottieni il token da `POST /api/v4/auth/token`, poi header `Authorization: Bearer <token>` su **ogni** altra chiamata. Riusa il token finché è valido; non richiederne uno per ogni request.
3. **Due ambienti:**
   - Produzione: `https://app.roxpay.eu`
   - Sandbox: `https://sandbox.roxpay.eu`
   Usa **sempre** la sandbox in sviluppo. Cambia solo la base URL, i path sono identici.
4. **Formato risposta uniforme:** quasi tutte le risposte hanno `Result: true|false` + `Message`. Controlla `Result` prima di fidarti del payload. Gli errori hanno spesso solo `{"Message": "Attention, <...>"}`.
5. **Validazione 400** restituisce una mappa `Errors` per-campo. **422** = payload malformato. **401** = token mancante/scaduto. **500** = errore server.
6. **PascalCase nei payload v4** (es. `AmountValue`, `TransactionId`, `CardAuthToken`), TRANNE alcuni moduli open-banking (PIS/AIS) che usano snake_case (`amount`, `redirect_url_success`, `fiscal_code`). Rispetta il casing esatto di ogni endpoint (vedi sezioni sotto).
7. **Mai loggare** BearerToken, CardNumber, Cvv, credenziali API. Non passare mai numeri di carta grezzi lato client se puoi tokenizzare.
8. **Idempotenza / mapping:** dove esiste `TransactionId` (o `ExternalId`), passa **il tuo** identificativo interno per collegare i record RoxPay al tuo sistema.

---

## 1. Autenticazione

### `POST /api/v4/auth/token`
Crea un bearer token (durata 12h) usabile per tutte le altre funzioni. Credenziali generabili dalla pagina "API Credentials".

**Request:**
```json
{
  "Username": "API-20260101-921A389E0E0854A",
  "Password": "********",
  "CompanyId": "CMP-20260101-000000000000"
}
```
- `CompanyId` è **opzionale**: passalo per ottenere un token scoped a una specifica company (se le credenziali vi hanno accesso). Se omesso, il token è per la company delle credenziali.

**Response 200:**
```json
{ "BearerToken": "eyJ...", "Message": "Successfully fetched auth token.", "Result": true, "StatusCode": 200 }
```

Codici errore: `400` bad request, `401` auth error, `404` not found, `422` validation, `500` server.

### Onboarding operativo (3 passaggi)
1. **Crea un utente API dedicato** dalla dashboard della piattaforma (credenziali e password si gestiscono lì).
2. **Genera il Bearer token** (sessione 12h) chiamando `/api/v4/auth/token` con quelle credenziali.
3. **Includi il token** nell'header `Authorization: Bearer <jwt>` di tutte le chiamate successive.

---

## 2. Mappa completa degli endpoint (89 operazioni, 20 gruppi)

### Authentication (1)
| Metodo | Path | Scopo |
|---|---|---|
| POST | `/api/v4/auth/token` | Ottieni bearer token (12h) |

### Payments (7) — cuore acquiring carte
| Metodo | Path | Scopo |
|---|---|---|
| POST | `/api/v4/payments/link` | Crea link di checkout hosted (payment gateway) |
| POST | `/api/v4/payments/authorize` | Pre-autorizza una lista di carte (card auth token) |
| POST | `/api/v4/payments/capture` | Cattura/settle una pre-auth (anche **parziale**) |
| POST | `/api/v4/payments/release` | Rilascia/void una pre-auth (anche parziale) |
| POST | `/api/v4/payments/refund` | Rimborsa transazioni (anche **parziale**) |
| POST | `/api/v4/payments/sepa-direct` | Addebito SEPA Direct Debit server-to-server |
| GET  | `/api/v4/payments/available-payment-methods` | Metodi di pagamento abilitati alla company |

### Wallet (5) — tokenizzazione carte (PCI/DSS)
| Metodo | Path | Scopo |
|---|---|---|
| POST | `/api/v4/wallet/cards` | Tokenizza carta grezza, ritorna token + `TokenizedCard` |
| GET  | `/api/v4/wallet/cards` | Lista carte tokenizzate (filtri + paginazione) |
| DELETE | `/api/v4/wallet/cards/{CardAuthToken}` | Elimina carta dal wallet |
| POST | `/api/v4/wallet/card/tokenize-from-endpoint` | (PCI Proxy) tokenizza da endpoint esterno |
| POST | `/api/v4/wallet/login-url` | URL one-time alla pagina wallet hosted del cliente |

### Banking Services (8) — e-money / conto merchant
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/banking/balance` | Saldo (Available/Reserved/Pending/Balance) + transfer instruments |
| GET  | `/api/v4/banking/ibans` | Lista conti collegati per payout |
| POST | `/api/v4/banking/ibans` | Collega un nuovo IBAN (verifica asincrona) |
| DELETE | `/api/v4/banking/ibans/{TransferInstrumentId}` | Rimuovi IBAN collegato |
| GET  | `/api/v4/banking/payouts` | Storico payout ricevuti |
| POST | `/api/v4/banking/withdraw` | Payout: da saldo a IBAN collegato |
| POST | `/api/v4/banking/recharge` | Ricarica saldo addebitando una carta wallet |
| POST | `/api/v4/banking/transfer` | Trasferisci saldo a un'altra company dello stesso portfolio |

### Iban Check (4) — validazione + VoP
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/iban-check/verify/basic/{iban}` | Validazione struttura/checksum |
| GET  | `/api/v4/iban-check/verify/detailed/{iban}` | Validazione + dati banca, SEPA, ecc. |
| POST | `/api/v4/iban-check/verify/vop` | Verification of Payee (match nome↔IBAN) |
| GET  | `/api/v4/iban-check/verify/vop/match-types` | Codici match-type VoP |

### PIS Services (9) — Payment Initiation (Fabrick, PSD2)
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/pis/affiliations` | Stato affiliazione PISP_IN (deve essere ACCEPTED) |
| POST | `/api/v4/pis/affiliations` | Avvia/riprendi affiliazione PISP_IN |
| GET  | `/api/v4/pis/config` | Snapshot config PIS (pronto o no) |
| GET  | `/api/v4/pis/ibans` | IBAN riceventi con stato creditor-sync |
| POST | `/api/v4/pis/ibans` | Registra IBAN ricevente + sync creditore |
| POST | `/api/v4/pis/ibans/sync` | Sync creditore per tutti gli IBAN mancanti (idempotente) |
| GET  | `/api/v4/pis/payments` | Storico pagamenti PIS (newest-first, paginato) |
| POST | `/api/v4/pis/payments` | Crea pagamento PIS + URL redirect PSU |
| GET  | `/api/v4/pis/payments/{payment_code}` | Stato live di un singolo pagamento PIS |

### AIS Services (5) — Account Information (Fabrick, PSD2)
| Metodo | Path | Scopo |
|---|---|---|
| POST | `/api/v4/ais/consent` | Avvia/refresh consenso AIS, ritorna URL banca |
| GET  | `/api/v4/ais/users` | Lista PSU con stato consenso |
| GET  | `/api/v4/ais/users/{user_ref}` | Profilo PSU + stato consenso |
| GET  | `/api/v4/ais/users/{user_ref}/snapshots` | Ultimo snapshot dati bancari (conti/saldi/movimenti) |
| POST | `/api/v4/ais/users/{user_ref}/sync` | Forza sync/refresh consenso (body vuoto) |

### POS terminal (4) — pagamenti in negozio
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/pos-terminal/connected-devices` | Terminali/SDK con connessione cloud attiva |
| POST | `/api/v4/pos-terminal/transactions/initialize` | Avvia pagamento su terminale fisico (sync, ~90s) |
| POST | `/api/v4/pos-terminal/receipts/print` | Stampa documento sul POS (sync) |
| POST | `/api/v4/pos-terminal/terminals/{terminal_id}/reassign` | Riassegna terminale a un altro store |

### Subscriptions (3) — ricorrenti
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/subscriptions` | Dettagli e stato subscription |
| POST | `/api/v4/subscriptions` | Crea subscription su carta tokenizzata |
| PUT  | `/api/v4/subscriptions/update/{SubscriptionId}` | Aggiorna stato (sospendi/attiva/annulla) + note |

### Transactions (2)
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/transactions` | Lista paginata (filtri: date, status, categoria, testo) |
| GET  | `/api/v4/transactions/{TransactionId}` | Dettaglio singola transazione (status refreshato dal provider) |

### Receipts (3) — scontrini fiscali (IT)
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/receipts` | Lista scontrini salvati |
| POST | `/api/v4/receipts` | Crea scontrino fiscale italiano (importi in cent) |
| GET  | `/api/v4/receipts/{receipt_uuid}` | Scontrino per UUID |

### Clients (4)
| Metodo | Path | Scopo |
|---|---|---|
| POST | `/api/v4/clients` | Crea cliente |
| POST | `/api/v4/clients/search` | Ricerca clienti (paginata) |
| PUT  | `/api/v4/clients/{ClientId}` | Aggiorna cliente |
| DELETE | `/api/v4/clients/{ClientId}` | Elimina cliente |

### Stores (5)
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/stores` | Lista store |
| POST | `/api/v4/stores` | Crea store (Reference generato server-side) |
| PATCH | `/api/v4/stores/{store_id}` | Aggiorna store (solo campi inviati) |
| PATCH | `/api/v4/stores/default-store` | Imposta store di default per Checkout |
| DELETE | `/api/v4/stores/{store_id}` | Chiudi (elimina) store — irreversibile |

### Webhooks (7)
| Metodo | Path | Scopo |
|---|---|---|
| GET  | `/api/v4/webhooks` | Lista configurazioni webhook |
| POST | `/api/v4/webhooks/create` | Registra webhook |
| PUT  | `/api/v4/webhooks/{WebhookId}` | Aggiorna webhook (Headers sostituisce l'intero set) |
| DELETE | `/api/v4/webhooks/{WebhookId}` | Elimina webhook |
| POST | `/api/v4/webhooks/{WebhookId}/test` | Test: invia un POST reale |
| GET  | `/api/v4/webhooks/deliveries` | Storico consegne + retry |
| GET  | `/api/v4/webhooks/event/type` | Tipi webhook + event types disponibili |

### Notifications (3) + WhatsApp (3) + Iframes (1)
| Metodo | Path | Scopo |
|---|---|---|
| POST | `/api/v4/notifications/sms` | Invia SMS |
| POST | `/api/v4/notifications/whatsapp` | Invia template WhatsApp (max 10 clienti) |
| GET  | `/api/v4/notifications/whatsapp/templates` | Lista template WhatsApp |
| GET  | `/api/v4/whatsapp/chats` | Chat attive |
| GET  | `/api/v4/whatsapp/chats/{ClientUuid}/messages` | Messaggi di una chat |
| POST | `/api/v4/whatsapp/chats/{ClientUuid}/message` | Invia messaggio free-text |
| POST | `/api/v4/iframes/whatsapp/chat-box` | Genera iframe chat-box WhatsApp |

### Onboarding (1) + Users (1)
| Metodo | Path | Scopo |
|---|---|---|
| POST | `/api/v4/onboarding/register` | Registra nuova company merchant (partner/admin only) |
| POST | `/api/v4/users` | Crea utente senza company |

### Information (13) — lookup/liste di supporto
`GET /api/v4/info/{...}` per: `nations`, `states/{NationId}`, `cities/{StateId}`, `genders`, `roles`, `client-types`, `category-sections`, `custom-lists`, `payment-categories`, `payment-providers`, `transaction-statuses`, `subscriptions-statuses`, `webhook-configuration-options`. Usali per popolare dropdown e per gli ID richiesti da altri payload.

---

## 3. Payload dei flussi principali (campi `*` = obbligatori)

### 3.1 Payment Link (hosted checkout) — `POST /api/v4/payments/link`
Schema: `MarshmallowGatewayEntrySchemaV4`.
```
* Amount               integer  (cent, es. 1250)
* Purpose              string
* SuccessRedirectUrl   string
* FailureRedirectUrl   string
* CancelRedirectUrl    string
  Currency             string   (default EUR)
  Title                string
  Description          string
  TransactionId        string   (tuo ID interno, max 100 char)
  PaymentMethods       string[] (es. ["visa","mastercard","sepa"]; da available-payment-methods)
  Providers            string[] (es. ["RoxDirect","FlowPay","Fabrick"])
  AllowTokenization    bool
  AutoCapture          bool
  Lang                 string   (es. "en","it")
  LinkDurationSeconds  int      (es. 86400)
  WebhookUrl           string
  SendConfirmationEmail bool
  HideEmailInput       bool
  ShopperStatement     string
  StoreReference       string
  Type                 string   (es. "embedded")
  Metadata             object   (vedi PaymentMetadata: billing_*, delivery_*, shopper_*, lodging.*, skip_3ds, moto, ...)
```

### 3.2 Pre-auth / Capture / Refund / Release (bulk)
Tutte accettano una lista `Items`.

**Authorize** (`/payments/authorize`) → `PreAuthEntrySchemaV4` per item:
```
* Amount         integer
* CardAuthToken  string  (da wallet)
  Currency, Email, Purpose, Title, TransactionId, Metadata{}
```
**Capture** (`/payments/capture`) → `{ "Items": [{ "TransactionId": "...", "Amount": 1250 }] }`
- `Amount` omesso/null ⇒ cattura l'intero residuo pre-autorizzato (capture parziale se specificato).

**Refund** (`/payments/refund`) → `{ "Items": [{ "TransactionId": "...", "Amount": 1250 }] }`
- `Amount` omesso ⇒ rimborso totale del rimborsabile.

**Release** (`/payments/release`) → `{ "Items": [{ "TransactionId": "..." }] }`
- `Amount` omesso ⇒ rilascia l'intera pre-auth.

### 3.3 SEPA Direct Debit — `POST /api/v4/payments/sepa-direct`
Schema: `MarshmallowSepaDirectEntrySchemaV4`.
```
* Amount               integer
* DebtorIban           string
* DebtorName           string
* StatementDescription string
  Currency, Description, Email, ShopperStatement, TransactionId
  PreAuthorization     bool
  Metadata             object
```

### 3.4 Wallet — tokenizzazione carta — `POST /api/v4/wallet/cards`
Schema: `TokenizeCardPayloadSchemaV4`.
```
* CardNumber       string
* CardHolderName   string
* ExpirationMonth  integer
* ExpirationYear   integer
* OwnerReference   string   (usato anche come ExternalId per la login-url wallet)
  Cvv              string
  AdditionalInfo   string
```
Ritorna `CardToken`/`CardAuthToken` da usare in authorize, recharge, subscriptions, e per `DELETE /wallet/cards/{CardAuthToken}`.

### 3.5 Banking
**Withdraw** (`WithdrawPayloadSchemaV4`):
```
* AmountValue          integer  (<= Available!)
  Currency, Description
  Priority             "regular"|"fast"  (fast = più veloce, possibili fee extra)
  TransferInstrumentId string  (se omesso usa l'IBAN di default)
```
> `403 OUTSTANDING_INVOICES_BLOCK`: payout bloccato per fatture insolute.

**Recharge** (`RechargeBalancePayloadSchemaV4`): `AmountValue*`, `CardAuthToken`, `Currency`, `Description`.
**Transfer** (`TransferBalancePayloadSchemaV4`): `AmountValue*`, `DestinationMerchantCode*` (CMP-...), `Currency`, `Description`.
**Connect IBAN** (`ConnectIbanPayloadSchemaV4`): `Iban*`, `CurrencyCode`. Poi poll `GET /banking/ibans` finché `Active: true`.

### 3.6 VoP — `POST /api/v4/iban-check/verify/vop`
```
* Iban   string
* Name   string   (nome beneficiario da verificare)
  ExternalId
```
Ritorna `VopResult`: `MATCH` / `CMTC` (close match) / `NMTC` (no match) / `NOAP` (not applicable). Vedi `GET /verify/vop/match-types`.

### 3.7 PIS payment — `POST /api/v4/pis/payments` (snake_case!)
```
* amount               integer  (cent)
* description          string
  creditor_iban_id     integer
  customer             object
  transfer_reason      string
  redirect_url_success string
  redirect_url_failure string
```
Prerequisito: affiliazione PISP_IN `ACCEPTED` + almeno un IBAN creditore synced (`GET /pis/config`). Ritorna un `RedirectUrl` hosted da inoltrare al pagatore.

### 3.8 AIS consent — `POST /api/v4/ais/consent` (snake_case!)
```
* first_name, last_name, email, birth_date, birth_place
  flow                 "lite"(default, one-shot) | "standard"(long-lived)
  fiscal_code          RICHIESTO se flow="standard" (validato contro nome/nascita)
  mobile, home_address{street,city,province,postal_code,country,building_number}
  redirect_url_success, redirect_url_failure
```
Ritorna `ConsentUrl` (redirect banca) + `UserRef`. Al ritorno dalla banca chiama `POST /ais/users/{user_ref}/sync`. Snapshot dati: `GET /ais/users/{user_ref}/snapshots` (può dare `Result:false, Message:"NoDataYet"` → continua a fare polling, non è un errore).

### 3.9 Subscription — `POST /api/v4/subscriptions`
```
* CardAuthToken        string   (da GET /wallet/cards)
  # esattamente UNA delle due forme:
  #  A) piano semplice: Amount + MonthsFrequency + TotalNumberOfPayments
  #  B) piano custom:   Charges[] (PlanChargeEntry)
  Amount, Currency, MonthsFrequency, TotalNumberOfPayments
  StartingDate  (formato "DD-MM-YYYY", es. "01-06-2026")
  Notes
```

### 3.10 Webhook — `POST /api/v4/webhooks/create`
```
* Url            string
* WebhookTypeId  integer   (categoria; da GET /webhooks/event/type)
* EventTypeIds   integer[] (es. [1,2,7])
  Headers        [{ "Key":"Authorization", "Value":"Bearer ..." }]  (sostituisce tutto il set su update)
```
RoxPay invierà un POST JSON al tuo `Url` per ogni evento sottoscritto, con gli header custom. Testa con `POST /webhooks/{WebhookId}/test`, ispeziona con `GET /webhooks/deliveries`.

### 3.11 POS terminal — `POST /api/v4/pos-terminal/transactions/initialize`
```
* PoiId                string   (es. S1F2-000158213130259)
* RequestedAmount      integer
* ExternalId           string
* StatementDescription string
  AutoCapture          bool
  Description          string
```
Chiamata **sincrona** (fino a ~90s): crea transazione Initialized, chiama il terminale, poi status → Authorized/Declined/TimedOut/TechnicalError. Se `AutoCapture:true` e autorizzazione ok, cattura subito.

### 3.12 Onboarding company — `POST /api/v4/onboarding/register` (partner/admin only)
```
* company_name, admin_email, country, legal_entity_type ("organization"|"individual"|"soleProprietorship")
  address_street/city/postal_code/state, administrator{}, reseller_uuid
```

---

## 4. Pattern di errore e stati

Formato generale: per qualsiasi status ≠ `200`, la risposta è sempre un JSON `{ "Message": "<descrizione errore>" }`. Alcuni endpoint arricchiscono questo con `Result: false` e/o una mappa `Errors` per-campo (tipicamente sulle validazioni).

Tabella codici:

| Codice | Significato |
|---|---|
| 200 | Successo |
| 400 | Bad Request — formato richiesta non valido |
| 401 | Non autorizzato — token mancante/scaduto |
| 404 | Risorsa non trovata / inesistente |
| 422 | Errore di validazione — payload malformato |
| 500 | Errore interno del server |
| 403 | (solo `banking/withdraw`) payout bloccato: `OUTSTANDING_INVOICES_BLOCK` |

Note operative:
- Successo logico: `Result: true`. Fallimento logico: `Result: false` (+ eventuale `Errors`).
- `400` validation → `{ "Errors": {campo: msg, ...}, "Message": "Validation failed.", "Result": false }`
- `401` → rifai `/auth/token` e ritenta (il client incluso lo fa in automatico).
- `500` → riprova con backoff; non ritokenizzare carte in loop.
- Stati transazione/subscription: recuperali da `GET /info/transaction-statuses` e `GET /info/subscriptions-statuses` invece di hardcodare stringhe.

---

## 5. Checklist di integrazione (ordine consigliato)

1. Credenziali API → salvale come secret (env), **mai** nel client.
2. Implementa un **token manager** (cache 12h, refresh automatico su 401).
3. Punta alla **sandbox** finché il flusso non è verde end-to-end.
4. Flussi carte: `wallet/cards` (tokenize) → `payments/authorize` → `payments/capture`/`refund`/`release`. Oppure hosted: `payments/link`.
5. Registra un **webhook** e verifica le consegne prima del go-live.
6. Per payout: collega IBAN (`banking/ibans` → poll `Active`) → `banking/withdraw`.
7. Open banking (opzionale): PIS richiede affiliazione ACCEPTED; AIS richiede consenso PSU.
8. Passa in **produzione** cambiando solo la base URL.

---

## 6. Supporto RoxPay
- Lapo Norfini (CTO) — lapo.norfini@roxpay.eu
- Lorenzo Spiridioni (CIO) — lorenzo.spiridioni@roxpay.eu
- Alessandro Petricci (DevOps/Cloud) — alessandro.petricci@roxpay.eu
- Uday Goraya (Fullstack) — uday.goraya@roxpay.eu

---

## 7. File allegati in questo pacchetto
- `ROXPAY_V4_MANUALE.md` — questo manuale.
- `roxpay_openapi.json` — spec OpenAPI completo (fonte di verità: usalo per generare client tipizzati).
- `roxpay_client.ts` — client TypeScript minimale (fetch nativo, token manager, tipi dei flussi principali).
- `roxpay_client.py` — client Python (`requests`) equivalente.
- `AGENTS.md` / `CLAUDE.md` — istruzioni brevi da mettere nella root del repo per Claude Code.
