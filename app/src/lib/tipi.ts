// Tipi condivisi dell'applicazione. Gli "enum" sono union di stringhe
// perché SQLite non supporta gli enum Prisma.

export const STATI_FATTURA = [
  'DA_INCASSARE',
  'PARZIALE',
  'PAGATA',
  'SCADUTA',
  'IN_SOLLECITO',
  'A_RISCHIO',
] as const;
export type StatoFattura = (typeof STATI_FATTURA)[number];

export const TIPI_SOLLECITO = ['EMAIL_GENTILE', 'EMAIL_FORMALE', 'SMS', 'WHATSAPP'] as const;
export type TipoSollecito = (typeof TIPI_SOLLECITO)[number];

export const METODI_PAGAMENTO = ['CARTA', 'BONIFICO_OB', 'SDD', 'PAY_LATER', 'ACCONTO'] as const;
export type MetodoPagamento = (typeof METODI_PAGAMENTO)[number];

export function euro(cent: number): string {
  return (cent / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
}
