/** File di backup: si accetta solo se è valido per intero. */
import { giornoSettimana } from './tempo';
import type { Confezione, Dati, Dose, Frequenza, Medicinale, Profilo, Terapia } from './tipi';

const FORMATO = 'armadietto-backup';
const VERSIONE = 1;

export const creaBackup = (dati: Dati, adesso: number): string =>
  JSON.stringify({ formato: FORMATO, versione: VERSIONE, creato: adesso, dati }, null, 1);

type Ignoto = Record<string, unknown>;
type Controlli<T> = { [K in keyof T]-?: (v: unknown) => boolean };

const testo = (v: unknown) => typeof v === 'string';
const pieno = (v: unknown) => typeof v === 'string' && v.trim() !== '';
const logico = (v: unknown) => typeof v === 'boolean';
const intero = (v: unknown): v is number => Number.isSafeInteger(v);
const quantita = (v: unknown) => intero(v) && v >= 0;
const oNullo = (f: (v: unknown) => boolean) => (v: unknown) => v === null || f(v);
const uno = (...ammessi: unknown[]) => (v: unknown) => ammessi.includes(v);
const lista = (f: (v: unknown) => boolean, minimo = 0) => (v: unknown) => Array.isArray(v) && v.length >= minimo && v.every(f);
const oggetto = (v: unknown): v is Ignoto => typeof v === 'object' && v !== null && !Array.isArray(v);
const conforme = <T>(controlli: Controlli<T>) => (v: unknown) =>
  oggetto(v) && Object.entries<(v: unknown) => boolean>(controlli).every(([campo, f]) => f(v[campo]));
const ora = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function data(v: unknown): boolean {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && giornoSettimana(v) > 0;
}
const tra = (min: number, max: number) => (v: unknown) => intero(v) && v >= min && v <= max;

const orari = lista(ora, 1);
const FREQUENZE: Record<string, (v: unknown) => boolean> = {
  giornaliera: conforme({ orari }),
  settimana: conforme({ giorni: lista(tra(1, 7), 1), orari }),
  alterni: conforme({ dal: data, orari }),
  mese: conforme({ giorno: tra(1, 31), orari }),
  ore: conforme({ ore: tra(1, 8760), prima: intero, conta: uno('previsto', 'effettivo') }),
  bisogno: () => true,
};
export const frequenzaValida = (v: unknown): v is Frequenza =>
  oggetto(v) && typeof v.tipo === 'string' && Object.hasOwn(FREQUENZE, v.tipo) && FREQUENZE[v.tipo]!(v);

const ARCHIVI: { [K in keyof Dati]: (v: unknown) => boolean } = {
  profili: conforme<Profilo>({ id: pieno, nome: pieno, tipo: uno('persona', 'animale'), colore: (v) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v) }),
  medicinali: conforme<Medicinale>({
    id: pieno, nome: pieno, principio: testo, scopo: testo, categoria: uno('farmaco', 'integratore', 'veterinario'), note: testo,
    forma: testo, unita: pieno, contaScorta: logico, aic: testo, soglia: oNullo(quantita), archiviato: logico,
  }),
  confezioni: conforme<Confezione>({
    id: pieno, medicinale: pieno, scadenza: data, lotto: testo, iniziale: oNullo(quantita), residua: oNullo(quantita), rimossa: logico,
  }),
  terapie: conforme<Terapia>({
    id: pieno, serie: pieno, profilo: pieno, medicinale: pieno, dose: tra(1, Number.MAX_SAFE_INTEGER), frequenza: frequenzaValida, da: intero, a: oNullo(intero),
  }),
  dosi: conforme<Dose>({
    id: pieno, terapia: pieno, numero: oNullo(quantita), previsto: intero, effettivo: oNullo(intero), segnata: oNullo(intero),
    stato: uno('aperta', 'presa', 'saltata'), rimandata: oNullo(intero), quantita, scarichi: lista(conforme({ confezione: pieno, quantita })), mancante: quantita,
  }),
};

function coerente(d: Dati): boolean {
  const ids = (righe: { id: string }[]) => new Set(righe.map((r) => r.id));
  const [profili, medicinali, confezioni, terapie] = [ids(d.profili), ids(d.medicinali), ids(d.confezioni), new Map(d.terapie.map((t) => [t.id, t]))];
  return (
    Object.values(d).every((righe: { id: string }[]) => ids(righe).size === righe.length) &&
    d.confezioni.every((c) => medicinali.has(c.medicinale)) &&
    d.terapie.every((t) => profili.has(t.profilo) && medicinali.has(t.medicinale)) &&
    d.dosi.every(
      (x) =>
        terapie.has(x.terapia) &&
        (x.stato !== 'presa' || x.effettivo !== null) &&
        (terapie.get(x.terapia)!.frequenza.tipo !== 'ore' || x.numero !== null) &&
        x.scarichi.every((s) => confezioni.has(s.confezione)),
    )
  );
}

export function leggiBackup(contenuto: string): { dati: Dati; creato: number } | { errore: string } {
  let b: unknown;
  try {
    b = JSON.parse(contenuto);
  } catch {
    b = null;
  }
  if (!oggetto(b) || b.formato !== FORMATO) return { errore: 'Il file non è un backup di Armadietto.' };
  if (intero(b.versione) && b.versione > VERSIONE) {
    return { errore: "Il backup viene da una versione più recente dell'app: aggiorna l'app e riprova." };
  }
  const { dati } = b;
  const archivi = Object.entries(ARCHIVI);
  if (b.versione !== VERSIONE || !intero(b.creato) || !oggetto(dati) || !archivi.every(([nome, f]) => lista(f)(dati[nome]))) {
    return { errore: 'Il backup è danneggiato: non è stato importato nulla.' };
  }
  const puliti = Object.fromEntries(archivi.map(([nome]) => [nome, dati[nome]])) as unknown as Dati;
  if (!coerente(puliti)) return { errore: 'Il backup è incompleto: non è stato importato nulla.' };
  return { dati: puliti, creato: b.creato };
}
