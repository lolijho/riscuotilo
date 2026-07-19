# Riscuotilo — Architettura interna

Applicazione in `app/`: **Next.js 15 (App Router, TypeScript) + Drizzle ORM + SQLite/libsql**.
In produzione il database si sposta su Turso o Postgres senza cambiare il codice applicativo.

> Nota ambiente: Prisma è stato scartato perché scarica i suoi binari da
> `binaries.prisma.sh`, host bloccato dalla policy di rete degli ambienti di
> sviluppo remoti. Drizzle è pure-JS e non ha questo problema.

## Struttura delle cartelle

```
app/
├── drizzle.config.ts            # config migrazioni (drizzle-kit push)
├── scripts/seed.ts              # dati demo (azienda, conto, clienti, fatture)
└── src/
    ├── lib/
    │   ├── db.ts                # client database (libsql + Drizzle)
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
            ├── sincronizza/route.ts    # POST scarico movimenti + riconcilia
            ├── solleciti/route.ts      # POST invio sollecito
            └── roxpay/webhook/route.ts # notifiche RoxPay (PISP/SDD)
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

## Integrazione RoxPay

**Tutta l'app parla solo con l'interfaccia `RoxPayClient`** (`roxpay/types.ts`):

| Metodo | Servizio RoxPay |
| --- | --- |
| `creaConsensoAis` / `listaConti` / `listaMovimenti` | AIS |
| `avviaBonifico` | PISP |
| `checkIban` | Check IBAN / VOP |

Implementazioni:

- `RoxPayMockClient` (`ROXPAY_MODE=mock`, default): movimenti simulati coerenti
  col seed — tutta l'app è provabile senza credenziali.
- `RoxPayHttpClient`: scheletro del client reale. Ogni punto da completare con
  il **manuale RoxPay** è marcato `TODO(manuale-roxpay)`: autenticazione,
  endpoint AIS/PISP/Check IBAN, formato e firma dei webhook.

Per passare al reale: implementare i TODO, valorizzare `ROXPAY_BASE_URL`,
`ROXPAY_API_KEY`, `ROXPAY_WEBHOOK_SECRET` e togliere `ROXPAY_MODE=mock`.
Nessun altro file va toccato.

## Avvio in locale

```bash
cd app
npm install
cp .env.example .env
npm run db:push    # crea lo schema SQLite
npm run db:seed    # dati demo
npm run dev        # http://localhost:3000
```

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
