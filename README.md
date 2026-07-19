# Riscuotilo.com

**Basta rincorrere i clienti.**

La piattaforma per incassare prima, controllare i pagamenti e ridurre gli insoluti:
collega banca e fatture, scopri subito chi non ha pagato e invia solleciti
automatici con link di pagamento.

## Contenuto del repository

- [`app/`](app/) — applicazione web (Next.js + Drizzle): dashboard insoluti, fatture, riconciliazione, solleciti, link di pagamento. Vedi [`docs/ARCHITETTURA.md`](docs/ARCHITETTURA.md).
- [`index.html`](index.html) — landing page iniziale (statica, pronta per GitHub Pages / qualsiasi hosting).
- [`docs/POSIZIONAMENTO.md`](docs/POSIZIONAMENTO.md) — posizionamento, funzioni principali, target, piani SaaS e roadmap MVP.
- [`docs/ARCHITETTURA.md`](docs/ARCHITETTURA.md) — struttura interna dell'app, modello dati, flussi e punti di integrazione RoxPay.

## MVP (Versione 1)

1. Registrazione azienda
2. Caricamento fatture XML/ZIP
3. Collegamento conto con RoxPay (Open Banking: AIS, PISP, SDD, Check IBAN, VOP)
4. Lista fatture con stato: pagata / non pagata / scaduta
5. Riconciliazione automatica con i movimenti bancari
6. Invio sollecito email
7. Link pagamento
8. Dashboard insoluti

Fasi successive: Pay Later, SDD, WhatsApp, AI per i solleciti, scoring clienti,
portale commercialista.

## Anteprima locale della landing

Basta aprire `index.html` nel browser, oppure:

```bash
python3 -m http.server 8000
# poi apri http://localhost:8000
```
