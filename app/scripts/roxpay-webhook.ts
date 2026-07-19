// Setup una-tantum dei webhook RoxPay (da eseguire con le credenziali in .env):
//
//   npx tsx scripts/roxpay-webhook.ts tipi
//     → elenca WebhookTypeId ed EventTypeIds disponibili (GET /webhooks/event/type)
//
//   npx tsx scripts/roxpay-webhook.ts registra <urlWebhook> <webhookTypeId> <eventTypeId...>
//     → registra il webhook con l'header X-Riscuotilo-Secret (ROXPAY_WEBHOOK_SECRET)
//       es: npx tsx scripts/roxpay-webhook.ts registra https://riscuotilo.com/api/roxpay/webhook 1 1 2 7
//
//   npx tsx scripts/roxpay-webhook.ts lista
//     → webhook registrati    |    consegne
//   npx tsx scripts/roxpay-webhook.ts test <webhookId>
//     → invia un POST di prova al webhook registrato

export {}; // rende il file un modulo (top-level await)

const baseUrl = process.env.ROXPAY_BASE_URL ?? 'https://sandbox.roxpay.eu';

async function token(): Promise<string> {
  const risposta = await fetch(`${baseUrl}/api/v4/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      Username: process.env.ROXPAY_USERNAME,
      Password: process.env.ROXPAY_PASSWORD,
      ...(process.env.ROXPAY_COMPANY_ID ? { CompanyId: process.env.ROXPAY_COMPANY_ID } : {}),
    }),
  });
  const dati = await risposta.json();
  if (!risposta.ok || !dati.BearerToken) throw new Error(`auth fallita: ${dati.Message ?? risposta.status}`);
  return dati.BearerToken;
}

async function chiama(metodo: string, percorso: string, body?: unknown) {
  const risposta = await fetch(`${baseUrl}${percorso}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const dati = await risposta.json().catch(() => ({}));
  console.log(`${metodo} ${percorso} → HTTP ${risposta.status}`);
  console.log(JSON.stringify(dati, null, 2));
  return dati;
}

const [comando, ...argomenti] = process.argv.slice(2);

switch (comando) {
  case 'tipi':
    await chiama('GET', '/api/v4/webhooks/event/type');
    break;
  case 'registra': {
    const [url, webhookTypeId, ...eventTypeIds] = argomenti;
    if (!url || !webhookTypeId || eventTypeIds.length === 0) {
      console.error('uso: registra <urlWebhook> <webhookTypeId> <eventTypeId...>');
      process.exit(1);
    }
    const segreto = process.env.ROXPAY_WEBHOOK_SECRET;
    if (!segreto) {
      console.error('imposta ROXPAY_WEBHOOK_SECRET in .env prima di registrare');
      process.exit(1);
    }
    await chiama('POST', '/api/v4/webhooks/create', {
      Url: url,
      WebhookTypeId: Number(webhookTypeId),
      EventTypeIds: eventTypeIds.map(Number),
      Headers: [{ Key: 'X-Riscuotilo-Secret', Value: segreto }],
    });
    break;
  }
  case 'lista':
    await chiama('GET', '/api/v4/webhooks');
    await chiama('GET', '/api/v4/webhooks/deliveries');
    break;
  case 'test':
    if (!argomenti[0]) {
      console.error('uso: test <webhookId>');
      process.exit(1);
    }
    await chiama('POST', `/api/v4/webhooks/${argomenti[0]}/test`);
    break;
  default:
    console.error('comandi: tipi | registra | lista | test');
    process.exit(1);
}
