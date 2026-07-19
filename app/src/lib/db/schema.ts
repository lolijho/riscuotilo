// Schema dati interno di Riscuotilo (Drizzle ORM, SQLite in sviluppo).
// Importi sempre in centesimi (integer) per evitare errori di arrotondamento.
// Gli "enum" sono String tipizzate in src/lib/tipi.ts.

import { randomUUID } from 'node:crypto';
import { relations } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID());

const adesso = () =>
  integer('creataIl', { mode: 'timestamp_ms' }).$defaultFn(() => new Date());

export const aziende = sqliteTable('aziende', {
  id: id(),
  ragioneSociale: text('ragioneSociale').notNull(),
  partitaIva: text('partitaIva').notNull().unique(),
  email: text('email').notNull(),
  telefono: text('telefono'),
  creataIl: adesso(),
});

// Conto collegato tramite RoxPay (AIS). consensoId contiene lo UserRef
// del PSU RoxPay (il titolare che ha autorizzato il consenso open banking).
export const contiBancari = sqliteTable(
  'contiBancari',
  {
    id: id(),
    aziendaId: text('aziendaId').notNull().references(() => aziende.id),
    iban: text('iban').notNull(),
    nomeBanca: text('nomeBanca'),
    provider: text('provider').notNull().default('ROXPAY'),
    consensoId: text('consensoId'),
    consensoScadenza: integer('consensoScadenza', { mode: 'timestamp_ms' }),
    ultimaSincronizzazione: integer('ultimaSincronizzazione', { mode: 'timestamp_ms' }),
  },
  (t) => [uniqueIndex('conto_azienda_iban').on(t.aziendaId, t.iban)],
);

// Movimento letto via AIS. Il vincolo (contoId, idEsterno) evita duplicati
// sincronizzando 4 volte al giorno.
export const movimentiBancari = sqliteTable(
  'movimentiBancari',
  {
    id: id(),
    contoId: text('contoId').notNull().references(() => contiBancari.id),
    idEsterno: text('idEsterno').notNull(),
    dataContabile: integer('dataContabile', { mode: 'timestamp_ms' }).notNull(),
    importoCent: integer('importoCent').notNull(),
    valuta: text('valuta').notNull().default('EUR'),
    causale: text('causale'),
    controparte: text('controparte'),
    ibanControparte: text('ibanControparte'),
    riconciliato: integer('riconciliato', { mode: 'boolean' }).notNull().default(false),
    fatturaId: text('fatturaId').references(() => fatture.id),
  },
  (t) => [uniqueIndex('movimento_conto_esterno').on(t.contoId, t.idEsterno)],
);

// Il debitore. ritardoMedioGiorni alimenta lo scoring
// "questo cliente paga sempre in ritardo".
export const clienti = sqliteTable(
  'clienti',
  {
    id: id(),
    aziendaId: text('aziendaId').notNull().references(() => aziende.id),
    denominazione: text('denominazione').notNull(),
    partitaIva: text('partitaIva'),
    codiceFiscale: text('codiceFiscale'),
    email: text('email'),
    telefono: text('telefono'),
    ritardoMedioGiorni: integer('ritardoMedioGiorni').notNull().default(0),
  },
  (t) => [index('cliente_azienda').on(t.aziendaId)],
);

// Stati: DA_INCASSARE | PARZIALE | PAGATA | SCADUTA | IN_SOLLECITO | A_RISCHIO
export const fatture = sqliteTable(
  'fatture',
  {
    id: id(),
    aziendaId: text('aziendaId').notNull().references(() => aziende.id),
    clienteId: text('clienteId').notNull().references(() => clienti.id),
    numero: text('numero').notNull(),
    dataEmissione: integer('dataEmissione', { mode: 'timestamp_ms' }).notNull(),
    dataScadenza: integer('dataScadenza', { mode: 'timestamp_ms' }).notNull(),
    importoTotaleCent: integer('importoTotaleCent').notNull(),
    importoIncassatoCent: integer('importoIncassatoCent').notNull().default(0),
    stato: text('stato').notNull().default('DA_INCASSARE'),
    xmlOriginale: text('xmlOriginale'),
    creataIl: adesso(),
  },
  (t) => [
    uniqueIndex('fattura_azienda_numero').on(t.aziendaId, t.numero),
    index('fattura_azienda_stato').on(t.aziendaId, t.stato),
  ],
);

// Tipi: EMAIL_GENTILE | EMAIL_FORMALE | SMS | WHATSAPP — Esiti: INVIATO | ERRORE
export const solleciti = sqliteTable(
  'solleciti',
  {
    id: id(),
    fatturaId: text('fatturaId').notNull().references(() => fatture.id),
    tipo: text('tipo').notNull(),
    esito: text('esito').notNull().default('INVIATO'),
    contenuto: text('contenuto').notNull(),
    inviatoIl: integer('inviatoIl', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
  },
  (t) => [index('sollecito_fattura').on(t.fatturaId)],
);

// Link "Paga ora" pubblico: /paga/[token].
// Metodi (CSV): CARTA | BONIFICO_OB | SDD | PAY_LATER | ACCONTO
// Stati: ATTIVO | PAGATO | SCADUTO | ANNULLATO
export const linkPagamenti = sqliteTable('linkPagamenti', {
  id: id(),
  fatturaId: text('fatturaId').notNull().unique().references(() => fatture.id),
  token: text('token').notNull().unique(),
  metodiAbilitati: text('metodiAbilitati').notNull().default('CARTA,BONIFICO_OB'),
  stato: text('stato').notNull().default('ATTIVO'),
  creatoIl: integer('creatoIl', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
  pagatoIl: integer('pagatoIl', { mode: 'timestamp_ms' }),
});

// Rate Pay Later / acconti. Stati: DA_PAGARE | PAGATA | SCADUTA
export const ratePagamento = sqliteTable(
  'ratePagamento',
  {
    id: id(),
    fatturaId: text('fatturaId').notNull().references(() => fatture.id),
    numeroRata: integer('numeroRata').notNull(),
    importoCent: integer('importoCent').notNull(),
    scadenza: integer('scadenza', { mode: 'timestamp_ms' }).notNull(),
    stato: text('stato').notNull().default('DA_PAGARE'),
  },
  (t) => [uniqueIndex('rata_fattura_numero').on(t.fatturaId, t.numeroRata)],
);

// Relazioni (per db.query.*.findMany({ with: ... }))

export const aziendeRelations = relations(aziende, ({ many }) => ({
  conti: many(contiBancari),
  clienti: many(clienti),
  fatture: many(fatture),
}));

export const contiRelations = relations(contiBancari, ({ one, many }) => ({
  azienda: one(aziende, { fields: [contiBancari.aziendaId], references: [aziende.id] }),
  movimenti: many(movimentiBancari),
}));

export const movimentiRelations = relations(movimentiBancari, ({ one }) => ({
  conto: one(contiBancari, { fields: [movimentiBancari.contoId], references: [contiBancari.id] }),
  fattura: one(fatture, { fields: [movimentiBancari.fatturaId], references: [fatture.id] }),
}));

export const clientiRelations = relations(clienti, ({ one, many }) => ({
  azienda: one(aziende, { fields: [clienti.aziendaId], references: [aziende.id] }),
  fatture: many(fatture),
}));

export const fattureRelations = relations(fatture, ({ one, many }) => ({
  azienda: one(aziende, { fields: [fatture.aziendaId], references: [aziende.id] }),
  cliente: one(clienti, { fields: [fatture.clienteId], references: [clienti.id] }),
  movimenti: many(movimentiBancari),
  solleciti: many(solleciti),
  linkPagamento: one(linkPagamenti),
  rate: many(ratePagamento),
}));

export const sollecitiRelations = relations(solleciti, ({ one }) => ({
  fattura: one(fatture, { fields: [solleciti.fatturaId], references: [fatture.id] }),
}));

export const linkPagamentiRelations = relations(linkPagamenti, ({ one }) => ({
  fattura: one(fatture, { fields: [linkPagamenti.fatturaId], references: [fatture.id] }),
}));

export const rateRelations = relations(ratePagamento, ({ one }) => ({
  fattura: one(fatture, { fields: [ratePagamento.fatturaId], references: [fatture.id] }),
}));
