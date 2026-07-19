CREATE TABLE "aziende" (
	"id" text PRIMARY KEY NOT NULL,
	"ragioneSociale" text NOT NULL,
	"partitaIva" text NOT NULL,
	"email" text NOT NULL,
	"telefono" text,
	"creataIl" timestamp with time zone DEFAULT now(),
	CONSTRAINT "aziende_partitaIva_unique" UNIQUE("partitaIva")
);
--> statement-breakpoint
CREATE TABLE "clienti" (
	"id" text PRIMARY KEY NOT NULL,
	"aziendaId" text NOT NULL,
	"denominazione" text NOT NULL,
	"partitaIva" text,
	"codiceFiscale" text,
	"email" text,
	"telefono" text,
	"ritardoMedioGiorni" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contiBancari" (
	"id" text PRIMARY KEY NOT NULL,
	"aziendaId" text NOT NULL,
	"iban" text NOT NULL,
	"nomeBanca" text,
	"provider" text DEFAULT 'ROXPAY' NOT NULL,
	"consensoId" text,
	"consensoScadenza" timestamp with time zone,
	"ultimaSincronizzazione" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "fatture" (
	"id" text PRIMARY KEY NOT NULL,
	"aziendaId" text NOT NULL,
	"clienteId" text NOT NULL,
	"numero" text NOT NULL,
	"dataEmissione" timestamp with time zone NOT NULL,
	"dataScadenza" timestamp with time zone NOT NULL,
	"importoTotaleCent" integer NOT NULL,
	"importoIncassatoCent" integer DEFAULT 0 NOT NULL,
	"stato" text DEFAULT 'DA_INCASSARE' NOT NULL,
	"xmlOriginale" text,
	"creataIl" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "linkPagamenti" (
	"id" text PRIMARY KEY NOT NULL,
	"fatturaId" text NOT NULL,
	"token" text NOT NULL,
	"metodiAbilitati" text DEFAULT 'CARTA,BONIFICO_OB' NOT NULL,
	"stato" text DEFAULT 'ATTIVO' NOT NULL,
	"creatoIl" timestamp with time zone DEFAULT now(),
	"pagatoIl" timestamp with time zone,
	CONSTRAINT "linkPagamenti_fatturaId_unique" UNIQUE("fatturaId"),
	CONSTRAINT "linkPagamenti_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "movimentiBancari" (
	"id" text PRIMARY KEY NOT NULL,
	"contoId" text NOT NULL,
	"idEsterno" text NOT NULL,
	"dataContabile" timestamp with time zone NOT NULL,
	"importoCent" integer NOT NULL,
	"valuta" text DEFAULT 'EUR' NOT NULL,
	"causale" text,
	"controparte" text,
	"ibanControparte" text,
	"riconciliato" boolean DEFAULT false NOT NULL,
	"fatturaId" text
);
--> statement-breakpoint
CREATE TABLE "ratePagamento" (
	"id" text PRIMARY KEY NOT NULL,
	"fatturaId" text NOT NULL,
	"numeroRata" integer NOT NULL,
	"importoCent" integer NOT NULL,
	"scadenza" timestamp with time zone NOT NULL,
	"stato" text DEFAULT 'DA_PAGARE' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "solleciti" (
	"id" text PRIMARY KEY NOT NULL,
	"fatturaId" text NOT NULL,
	"tipo" text NOT NULL,
	"esito" text DEFAULT 'INVIATO' NOT NULL,
	"contenuto" text NOT NULL,
	"inviatoIl" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "clienti" ADD CONSTRAINT "clienti_aziendaId_aziende_id_fk" FOREIGN KEY ("aziendaId") REFERENCES "public"."aziende"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contiBancari" ADD CONSTRAINT "contiBancari_aziendaId_aziende_id_fk" FOREIGN KEY ("aziendaId") REFERENCES "public"."aziende"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fatture" ADD CONSTRAINT "fatture_aziendaId_aziende_id_fk" FOREIGN KEY ("aziendaId") REFERENCES "public"."aziende"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fatture" ADD CONSTRAINT "fatture_clienteId_clienti_id_fk" FOREIGN KEY ("clienteId") REFERENCES "public"."clienti"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "linkPagamenti" ADD CONSTRAINT "linkPagamenti_fatturaId_fatture_id_fk" FOREIGN KEY ("fatturaId") REFERENCES "public"."fatture"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentiBancari" ADD CONSTRAINT "movimentiBancari_contoId_contiBancari_id_fk" FOREIGN KEY ("contoId") REFERENCES "public"."contiBancari"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentiBancari" ADD CONSTRAINT "movimentiBancari_fatturaId_fatture_id_fk" FOREIGN KEY ("fatturaId") REFERENCES "public"."fatture"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratePagamento" ADD CONSTRAINT "ratePagamento_fatturaId_fatture_id_fk" FOREIGN KEY ("fatturaId") REFERENCES "public"."fatture"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solleciti" ADD CONSTRAINT "solleciti_fatturaId_fatture_id_fk" FOREIGN KEY ("fatturaId") REFERENCES "public"."fatture"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cliente_azienda" ON "clienti" USING btree ("aziendaId");--> statement-breakpoint
CREATE UNIQUE INDEX "conto_azienda_iban" ON "contiBancari" USING btree ("aziendaId","iban");--> statement-breakpoint
CREATE UNIQUE INDEX "fattura_azienda_numero" ON "fatture" USING btree ("aziendaId","numero");--> statement-breakpoint
CREATE INDEX "fattura_azienda_stato" ON "fatture" USING btree ("aziendaId","stato");--> statement-breakpoint
CREATE UNIQUE INDEX "movimento_conto_esterno" ON "movimentiBancari" USING btree ("contoId","idEsterno");--> statement-breakpoint
CREATE UNIQUE INDEX "rata_fattura_numero" ON "ratePagamento" USING btree ("fatturaId","numeroRata");--> statement-breakpoint
CREATE INDEX "sollecito_fattura" ON "solleciti" USING btree ("fatturaId");