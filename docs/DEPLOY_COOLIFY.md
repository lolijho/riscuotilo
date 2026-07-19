# Deploy di Riscuotilo su Coolify

Stack in produzione: **Next.js standalone in Docker + PostgreSQL**.
Le migrazioni si applicano da sole a ogni avvio del container
(`docker-entrypoint.sh` → `scripts/migrate.mjs`), quindi il deploy è:
push su GitHub → Coolify builda → il container migra e parte.

## 1. Crea il database PostgreSQL

1. In Coolify: **+ New → Database → PostgreSQL** (16 o superiore va bene).
2. Dai un nome (es. `riscuotilo-db`) e avvialo.
3. Copia la **connection string interna** (quella `postgres://...@<nome-servizio>:5432/...`):
   l'app e il DB girano sulla stessa rete Docker di Coolify, quindi usa
   l'hostname interno, non l'URL pubblico. Non serve esporre il DB su internet.

## 2. Crea l'applicazione

1. **+ New → Application → Public/Private Repository** e collega
   `lolijho/riscuotilo` (branch che vuoi deployare).
2. **Build Pack**: `Dockerfile`.
3. **Base Directory**: `/app` (il Dockerfile sta in `app/Dockerfile`).
4. **Port**: `3000`.
5. Health check (opzionale ma consigliato): path `/api/health`.

## 3. Variabili d'ambiente

Nella sezione **Environment Variables** dell'app:

| Variabile | Valore |
| --- | --- |
| `DATABASE_URL` | connection string interna del Postgres del punto 1 |
| `URL_PUBBLICO` | l'URL pubblico dell'app, es. `https://app.riscuotilo.com` (usato nei link "Paga ora" e nei redirect RoxPay) |
| `ROXPAY_MODE` | `mock` finché non hai le credenziali; poi **rimuovila** |
| `ROXPAY_BASE_URL` | `https://sandbox.roxpay.eu` (poi `https://app.roxpay.eu` in produzione) |
| `ROXPAY_USERNAME` / `ROXPAY_PASSWORD` | credenziali API RoxPay |
| `ROXPAY_COMPANY_ID` | opzionale |
| `ROXPAY_WEBHOOK_SECRET` | stringa casuale lunga (es. `openssl rand -hex 32`) |
| `EMAIL_MODE` | `console` finché non colleghi un provider email |
| `EMAIL_FROM` | `solleciti@riscuotilo.com` |

## 4. Dominio e primo deploy

1. Assegna il dominio all'app in Coolify (con HTTPS automatico).
2. **Deploy**. Nei log del container devi vedere:
   ```
   [avvio] applico le migrazioni database...
   [migrate] applicata 0000_....sql
   [avvio] avvio Riscuotilo sulla porta 3000
   ```
3. Verifica: `https://<dominio>/api/health` → `{"ok":true}`.

### Dati demo (opzionale)

Il seed non gira in automatico in produzione. Per provare l'app con i dati
demo, dal terminale del container Coolify non è possibile (l'immagine
standalone non ha tsx): esegui il seed dalla tua macchina puntando al DB:

```bash
cd app && DATABASE_URL="<url pubblico o tunnel del Postgres>" npm run db:seed
```

## 5. Dopo il deploy

- **Webhook RoxPay** (quando esci dalla modalità mock):
  ```bash
  cd app
  ROXPAY_BASE_URL=... ROXPAY_USERNAME=... ROXPAY_PASSWORD=... ROXPAY_WEBHOOK_SECRET=... \
    npx tsx scripts/roxpay-webhook.ts tipi        # scegli WebhookTypeId/EventTypeIds
    npx tsx scripts/roxpay-webhook.ts registra https://<dominio>/api/roxpay/webhook <typeId> <eventIds...>
  ```
- **Cron sincronizzazione** (4 volte al giorno per conto, costo AIS €0,10 a
  verifica): in Coolify crea una **Scheduled Task** sull'app, es. alle
  7:00, 12:00, 17:00, 21:00:
  ```
  wget -q -O- --post-data='{"aziendaId":"<id>"}' --header='Content-Type: application/json' http://localhost:3000/api/sincronizza
  ```
  (quando arriverà il multi-azienda, l'endpoint accetterà "tutte le aziende").

## 6. Modifiche allo schema dati

Dopo aver cambiato `src/lib/db/schema.ts`:

```bash
cd app && npm run db:generate   # crea il nuovo file SQL in drizzle/
git add drizzle && git commit && git push
```

Al deploy successivo il container applica solo le migrazioni nuove
(tracciate nella tabella `_migrazioni`).

## Nota: landing page

`index.html` (root del repo) è la landing statica: deployala come app
separata su Coolify (**Static** build pack, base directory `/`) sul dominio
principale `riscuotilo.com`, con l'app su `app.riscuotilo.com`.
