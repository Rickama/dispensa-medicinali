/** Regole pure sugli orari dei promemoria, usate sia dall'app sia dal server. */

export const MINUTO = 60_000;
export const GIORNO = 24 * 60 * MINUTO;
/** Il server tiene in coda al massimo 30 giorni di promemoria. */
export const GIORNI_IN_CODA = 30;

/** Primo minuto intero non precedente a `adesso + minuti`: il server controlla la coda ogni minuto. */
export function traMinuti(adesso: number, minuti: number): number {
  return Math.ceil((adesso + minuti * MINUTO) / MINUTO) * MINUTO;
}

/** I due modi di spedire una notifica, a confronto nella fase 1: A dichiarativo, B classico. */
export type Formato = 'A' | 'B';

export type EsitoOrario = 'valido' | 'non-valido' | 'passato' | 'troppo-lontano';

export function controllaOrario(previsto: unknown, adesso: number): EsitoOrario {
  if (typeof previsto !== 'number' || !Number.isSafeInteger(previsto) || previsto % MINUTO !== 0) return 'non-valido';
  if (previsto <= adesso) return 'passato';
  if (previsto > adesso + GIORNI_IN_CODA * GIORNO) return 'troppo-lontano';
  return 'valido';
}

const formato = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function parti(ms: number): Record<string, string> {
  return Object.fromEntries(formato.formatToParts(ms).map((p) => [p.type, p.value]));
}

/** Per esempio "24/12 08:30", sempre nel fuso italiano. */
export function dataOra(ms: number): string {
  const p = parti(ms);
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`;
}

/** Per esempio "08:30:05", sempre nel fuso italiano. */
export function oraPrecisa(ms: number): string {
  const p = parti(ms);
  return `${p.hour}:${p.minute}:${p.second}`;
}

/** Ritardo leggibile, per esempio "+4 s" o "+3 min 10 s". */
export function ritardo(previsto: number, effettivo: number): string {
  const secondi = Math.round((effettivo - previsto) / 1000);
  const segno = secondi < 0 ? '-' : '+';
  const s = Math.abs(secondi);
  if (s < 60) return `${segno}${s} s`;
  if (s < 3600) return `${segno}${Math.floor(s / 60)} min ${s % 60} s`;
  return `${segno}${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}
