/** Calcolo delle dosi previste. Gli orari vengono sempre dalla terapia inserita dall'utente. */
import { dataDi, fineMese, giorniTra, giornoSettimana, istante, ORA, piuGiorni } from './tempo';
import type { Dose, Frequenza, Terapia } from './tipi';

export interface Prevista {
  id: string;
  numero: number | null;
  previsto: number;
}

type AOre = Extract<Frequenza, { tipo: 'ore' }>;
type AOrari = Extract<Frequenza, { orari: string[] }>;

const valida = (t: Terapia, ms: number) => ms >= t.da && (t.a === null || ms < t.a);

/** Chiude una versione. Se non era ancora iniziata resta vuota, con inizio e fine uguali. */
export const chiudi = (t: Terapia, quando: number): Terapia => ({ ...t, a: Math.max(t.da, Math.min(t.a ?? Infinity, quando)) });

/** Le versioni da elencare: senza quelle vuote e quelle già sostituite da una successiva. */
export function versioniAttuali(terapie: Terapia[], adesso: number): Terapia[] {
  const vere = terapie.filter((t) => t.a === null || t.a > t.da);
  return vere.filter((t) => t.a === null || t.a > adesso || !vere.some((x) => x.serie === t.serie && x.da > t.da));
}

function cade(f: AOrari, data: string): boolean {
  switch (f.tipo) {
    case 'giornaliera':
      return true;
    case 'settimana':
      return f.giorni.includes(giornoSettimana(data));
    case 'alterni':
      return data >= f.dal && giorniTra(f.dal, data) % 2 === 0;
    case 'mese': {
      const ultimo = fineMese(data.slice(0, 7));
      return Number(data.slice(8)) === Math.min(f.giorno, Number(ultimo.slice(8)));
    }
  }
}

function aOrari(t: Terapia, f: AOrari, da: number, a: number): Prevista[] {
  const trovate: Prevista[] = [];
  const orari = [...new Set(f.orari)].sort();
  for (let data = dataDi(da); data <= dataDi(a); data = piuGiorni(data, 1)) {
    if (!cade(f, data)) continue;
    for (const ora of orari) {
      const previsto = istante(data, ora);
      if (previsto >= da && previsto < a) trovate.push({ id: `${t.id}|${data}T${ora}`, numero: null, previsto });
    }
  }
  return trovate;
}

function aOre(t: Terapia, f: AOre, da: number, a: number): Prevista[] {
  const trovate: Prevista[] = [];
  const passo = f.ore * ORA;
  for (let n = Math.max(0, Math.ceil((da - f.prima) / passo)); f.prima + n * passo < a; n++) {
    trovate.push({ id: `${t.id}|${n}`, numero: n, previsto: f.prima + n * passo });
  }
  return trovate;
}

/** Con il conteggio dall'orario effettivo c'è una sola dose aperta: quella dopo l'ultima segnata. */
export function doseAperta(t: Terapia, registrate: Dose[]): Prevista | null {
  if (t.frequenza.tipo !== 'ore' || t.frequenza.conta !== 'effettivo') return null;
  const ultima = registrate
    .filter((d) => d.terapia === t.id && d.stato !== 'aperta')
    .reduce<Dose | null>((max, d) => (max && max.numero! > d.numero! ? max : d), null);
  const numero = ultima ? ultima.numero! + 1 : 0;
  const base = ultima?.stato === 'presa' ? ultima.effettivo! : ultima?.previsto;
  const previsto = base === undefined ? t.frequenza.prima : base + t.frequenza.ore * ORA;
  return valida(t, previsto) ? { id: `${t.id}|${numero}`, numero, previsto } : null;
}

/** Dosi previste tra `da` (compreso) e `a` (escluso). */
export function dosiPreviste(t: Terapia, registrate: Dose[], da: number, a: number): Prevista[] {
  const f = t.frequenza;
  if (f.tipo === 'bisogno') return [];
  const inizio = Math.max(da, t.da);
  const fine = Math.min(a, t.a ?? Infinity);
  if (inizio >= fine) return [];
  if (f.tipo !== 'ore') return aOrari(t, f, inizio, fine);
  if (f.conta === 'previsto') return aOre(t, f, inizio, fine);
  const aperta = doseAperta(t, registrate);
  return aperta && aperta.previsto >= inizio && aperta.previsto < fine ? [aperta] : [];
}

/** Anteprima da far controllare all'utente prima di salvare. */
export function prossimeDosi(t: Terapia, adesso: number, quante: number): number[] {
  const f = t.frequenza;
  const puntuale: Terapia = f.tipo === 'ore' ? { ...t, frequenza: { ...f, conta: 'previsto' } } : t;
  const inizio = Math.max(adesso, t.da);
  return dosiPreviste(puntuale, [], inizio, inizio + 400 * 24 * ORA)
    .slice(0, quante)
    .map((p) => p.previsto);
}
