/** Date e orari, sempre nel fuso italiano. Date come "AAAA-MM-GG", ore come "HH:MM", istanti in millisecondi. */
import { Temporal } from 'temporal-polyfill';

const FUSO = 'Europe/Rome';
export const ORA = 3_600_000;

const locale = (ms: number) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(FUSO);
const giorno = (data: string) => Temporal.PlainDate.from(data);

export function istante(data: string, ora: string): number {
  const richiesto = giorno(data).toPlainDateTime(ora);
  const trovato = richiesto.toZonedDateTime(FUSO, { disambiguation: 'earlier' });
  if (trovato.toPlainDateTime().equals(richiesto)) return trovato.epochMilliseconds;
  // Ora saltata: la regola di Temporal darebbe 3:30 per le 2:30, qui si passa sempre alle 3:00.
  return giorno(data).toPlainDateTime('03:00').toZonedDateTime(FUSO).epochMilliseconds;
}

export const dataDi = (ms: number): string => locale(ms).toPlainDate().toString();
export const oraDi = (ms: number): string => locale(ms).toPlainTime().toString({ smallestUnit: 'minute' });

export const piuGiorni = (data: string, n: number): string => giorno(data).add({ days: n }).toString();
export const giorniTra = (a: string, b: string): number => giorno(a).until(giorno(b), { largestUnit: 'day' }).days;
/** 1 è lunedì, 7 è domenica. */
export const giornoSettimana = (data: string): number => giorno(data).dayOfWeek;
/** Ultimo giorno di un mese scritto "AAAA-MM". */
export const fineMese = (mese: string): string => giorno(`${mese}-01`).with({ day: 31 }).toString();
