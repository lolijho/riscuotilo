# Riscuotilo — Architettura interna

Applicazione in `app/`: **Next.js 15 (App Router, TypeScript) + Drizzle ORM + PostgreSQL**.
Deploy in Docker su Coolify (vedi `docs/DEPLOY_COOLIFY.md`): build standalone,
migrazioni automatiche all'avvio del container, health check su `/api/health`.

> Nota: Prisma è stato scartato perché scarica i suoi binari da
> `binaries.prisma.sh`, host bloccato dalla policy di rete degli ambienti di
> sviluppo remoti. Drizzle è pure-JS e non ha questo problema.

## Struttura delle cartelle

```
app/
├── Dockerfile                   # immagine per Coolify (standalone + migrazioni)
├── docker-entrypoint.sh         # migra il DB e avvia il server
├── drizzle.config.ts            # config drizzle-kit (dialetto postgresql)
├── drizzle/                     # migrazioni SQL versionate
├── scripts/seed.ts              # dati demo (azienda, conto, clienti, fatture)
├── scripts/migrate.mjs          # applica le migrazioni (usato anche nel container)
└── src/
    ├── lib/
    │   ├── db.ts                # client database (pg Pool + Drizzle)
    │   ├── db/schema.ts         # SCHEMA DATI (tabelle + relazioni)
    │   ├── tipi.ts              # stati fattura, tipi sollecito, metodi pagamento
    │   ├── fatturapa.ts         # parser XML FatturaPA → dati fattura
    │   ├── riconciliazione.ts   # motore di matching movimenti ↔ fatture
    │   ├── sincronizzazione.ts  # scarico movimenti AIS + riconciliazione
    │   ├── solleciti.ts         # template messaggi + invio email
    │   └── roxpay/
    │       ├── types.ts         # CONTRATTO RoxPay (interfaccia unica)
    │       ├── client.ts        # client HTTP reale — TODO(manuale-roxpay)
    │       └── mock.ts          # client simulato per sviluppo/demo
    └── app/
        ├── page.tsx             # dashboard insoluti
        ├── fatture/page.tsx     # lista fatture
        ├── paga/[token]/page.tsx# pagina pubblica "Paga ora"
        └── api/
            ├── fatture/route.ts        # GET lista / POST upload XML
            ├── conti/route.ts          # POST consenso AIS / PUT registra conti
            ├── sincronizza/route.ts    # POST scarico movimenti + riconcilia
            ├── solleciti/route.ts      # POST invio sollecito
            ├── paga/[token]/checkout/  # POST → redirect a carta/bonifico RoxPay
            └── roxpay/webhook/route.ts # notifiche RoxPay (verifica segreto + incassi)
```

## Modello dati

Tutti gli importi sono **in centesimi** (integer). Tabelle:

- **aziende** — il cliente di Riscuotilo (tenant).
- **contiBancari** — conti collegati via RoxPay; `consensoId` = consenso AIS,
  `ultimaSincronizzazione` guida lo scarico incrementale.
- **movimentiBancari** — righe lette via AIS; vincolo unico `(contoId, idEsterno)`
  così sincronizzare 4 volte al giorno non duplica mai.
- **clienti** — i debitori; `ritardoMedioGiorni` alimenterà lo scoring.
- **fatture** — stato: `DA_INCASSARE | PARZIALE | PAGATA | SCADUTA | IN_SOLLECITO | A_RISCHIO`;
  vincolo unico `(aziendaId, numero)`.
- **solleciti** — timeline per fattura: tipo (`EMAIL_GENTILE | EMAIL_FORMALE | SMS | WHATSAPP`),
  esito, contenuto inviato.
- **linkPagamenti** — token pubblico `/paga/[token]`, metodi abilitati
  (`CARTA, BONIFICO_OB, SDD, PAY_LATER, ACCONTO`), stato.
- **ratePagamento** — rate Pay Later / acconti (fase 2).

## Flussi principali

### 1. Caricamento fattura
`POST /api/fatture` con XML FatturaPA → `fatturapa.ts` estrae numero, date,
importo e cessionario → il cliente viene creato o riusato (match su P.IVA, poi
denominazione) → nasce la fattura col suo link di pagamento.

### 2. Sincronizzazione + riconciliazione (il cuore del prodotto)
`POST /api/sincronizza` (in produzione: cron **4 volte/giorno per conto**,
costo AIS €0,10 a verifica):

1. `sincronizzazione.ts` chiede i movimenti a RoxPay dal punto dell'ultima sincronizzazione;
2. inserimento idempotente (conflitti su `idEsterno` ignorati);
3. `riconciliazione.ts` fa il matching in ordine di forza:
   1. numero fattura contenuto nella causale (gestisce anche i pagamenti parziali);
   2. importo = residuo di una sola fattura del cliente con controparte simile;
   3. importo = residuo di una sola fattura aperta in assoluto;
4. `aggiornaStati()` ricalcola lo stato di ogni fattura
   (pagata / parziale / scaduta / in sollecito / a rischio dopo 30 giorni).

### 3. Solleciti
`POST /api/solleciti` → template in `solleciti.ts` (gentile, formale, SMS/WhatsApp)
con il link `/paga/[token]` dentro → invio via `EmailProvider`
(`EMAIL_MODE=console` in sviluppo; SMTP/Resend si aggiungono implementando
l'interfaccia) → il sollecito resta registrato in timeline e la fattura passa
`SCADUTA → IN_SOLLECITO`.

### 4. Pagamento
`/paga/[token]` mostra fattura, residuo e metodi. L'attivazione reale di
carta/PISP/SDD/Pay Later avviene con l'integrazione RoxPay; l'esito arriva su
`POST /api/roxpay/webhook`.

## Integrazione RoxPay (API v4 — manuale in `docs/ROXPAY_V4_MANUALE.md`)

**Tutta l'app parla solo con l'interfaccia `RoxPayClient`** (`roxpay/types.ts`):

| Metodo | Endpoint RoxPay v4 |
| --- | --- |
| `creaConsensoAis` | `POST /api/v4/ais/consent` (snake_case, flow `standard` + codice fiscale per il consenso long-lived) |
| `sincronizzaConsenso` | `POST /api/v4/ais/users/{user_ref}/sync` |
| `listaConti` / `listaMovimenti` | `GET /api/v4/ais/users/{user_ref}/snapshots` (gestisce `NoDataYet`) |
| `avviaBonifico` | `POST /api/v4/pis/payments` → `RedirectUrl` per il debitore |
| `creaLinkPagamentoCarta` | `POST /api/v4/payments/link` (checkout hosted, `AutoCapture`, `TransactionId` = token del nostro link) |
| `addebitoSdd` | `POST /api/v4/payments/sepa-direct` |
| `checkIban` | `POST /api/v4/iban-check/verify/vop` (MATCH/CMTC/NMTC/NOAP) |

Implementazioni (factory `creaRoxPayClient()`, il resto dell'app non sa quale usa):

- `RoxPayMockClient` (`ROXPAY_MODE=mock`, default): simula consenso, movimenti,
  checkout e VoP — tutta l'app è provabile senza credenziali.
- `RoxPayHttpClient`: client reale con token manager (JWT Bearer 12h in cache,
  refresh automatico su 401), controllo `Result`, casing corretto per modulo
  (AIS/PIS snake_case, resto PascalCase), importi sempre in centesimi.

Flussi collegati:

- **Collegamento conto**: `POST /api/conti` (crea consenso → redirect banca) e
  `PUT /api/conti` al ritorno (sync + snapshot → registra i conti con lo UserRef).
- **Checkout**: `POST /api/paga/[token]/checkout` con `metodo=CARTA|BONIFICO_OB`
  → 303 verso il checkout hosted o la banca del debitore.
- **Webhook**: registrazione una-tantum con `scripts/roxpay-webhook.ts`
  (header custom `X-Riscuotilo-Secret`); `POST /api/roxpay/webhook` verifica il
  segreto e, se l'evento porta un `TransactionId` = token di un nostro link con
  stato di successo, marca link PAGATO + fattura incassata.

Per passare al reale: compilare in `.env` `ROXPAY_USERNAME`, `ROXPAY_PASSWORD`,
`ROXPAY_COMPANY_ID` (opzionale), `ROXPAY_WEBHOOK_SECRET`, lasciare
`ROXPAY_BASE_URL` sulla sandbox finché il flusso non è verde, togliere
`ROXPAY_MODE=mock`. Prerequisiti una-tantum lato RoxPay: affiliazione PISP_IN
`ACCEPTED` + IBAN creditore synced (per i bonifici), webhook registrato.

> Da verificare con lo spec OpenAPI completo (`roxpay_openapi.json`, non ancora
> nel repo): la forma esatta dello snapshot AIS (il parser in `client.ts` è
> tollerante sui nomi campo ma va confermato) e i nomi degli stati transazione
> nei webhook (oggi: authorized/captured/settled/completed/success/paid/executed).

## Avvio in locale

Serve un PostgreSQL raggiungibile (locale o remoto), poi:

```bash
cd app
npm install
cp .env.example .env    # imposta DATABASE_URL sul tuo Postgres
npm run db:migrate      # applica le migrazioni (drizzle/*.sql)
npm run db:seed         # dati demo
npm run dev             # http://localhost:3000
```

Dopo ogni modifica a `src/lib/db/schema.ts`: `npm run db:generate` e committa
il nuovo file in `drizzle/` — in produzione il container lo applica da solo.

Demo del flusso completo:

```bash
# id azienda demo
AZIENDA=$(node -e "const{createClient}=require('@libsql/client');createClient({url:'file:dev.db'}).execute('SELECT id FROM aziende LIMIT 1').then(r=>console.log(r.rows[0].id))")

# scarica movimenti (mock) e riconcilia
curl -X POST localhost:3000/api/sincronizza -H 'Content-Type: application/json' -d "{\"aziendaId\":\"$AZIENDA\"}"

# invia un sollecito (l'email finisce nel log del server con EMAIL_MODE=console)
curl -X POST localhost:3000/api/solleciti -H 'Content-Type: application/json' -d '{"fatturaId":"<id>","tipo":"EMAIL_GENTILE"}'
```

## Fuori scope dell'MVP (fase 2)

Autenticazione/multi-tenant reale, Pay Later con piani rate, mandati SDD,
provider SMS/WhatsApp, scoring clienti, portale commercialista, AI per i
solleciti. Lo schema dati li prevede già (`ratePagamento`, `ritardoMedioGiorni`).
