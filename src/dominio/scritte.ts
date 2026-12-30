/** Ricava scadenza e nome dal testo letto in una foto. La lettura sbaglia spesso: nel dubbio sceglie l'utente. */
import { semplice } from './inventario';
import { fineMese } from './tempo';

/** Date possibili, "AAAA-MM" o "AAAA-MM-GG". `certa` è l'unica che si può compilare da sola. */
export interface DateLette {
  certa: string;
  possibili: string[];
}

const MESI: Record<string, string> = {
  GEN: '01', JAN: '01', FEB: '02', MAR: '03', APR: '04', MAG: '05', MAY: '05', GIU: '06', JUN: '06', LUG: '07', JUL: '07',
  AGO: '08', AUG: '08', SET: '09', SEP: '09', OTT: '10', OCT: '10', NOV: '11', DIC: '12', DEC: '12',
};
/** Una cifra, o una lettera che il lettore scambia spesso per una cifra. */
const C = '[\\dOIL|]';
const SEPARATORE = '\\s?[/.\\-]\\s?';
const INIZIO = '(?<!\\d)(?<!\\d[/.\\-]\\s?)';
const FINE = '(?!\\d)(?!\\s?[/.\\-]\\s?\\d)';
const FORME = [
  // 31/03/2028, 03/2028, 03/28
  new RegExp(`${INIZIO}(?:(?<g>${C}{1,2})${SEPARATORE})?(?<m>${C}{1,2})${SEPARATORE}(?<a>2${C}{3}|${C}{2})${FINE}`, 'g'),
  // 03 2028
  new RegExp(`${INIZIO}(?<m>[01]\\d)\\s(?<a>20\\d\\d)${FINE}`, 'g'),
  // 2028-03, 2028-03-31
  new RegExp(`${INIZIO}(?<a>2${C}{3})${SEPARATORE}(?<m>${C}{2})(?:${SEPARATORE}(?<g>${C}{2}))?${FINE}`, 'g'),
  // MAR 2028, 31 marzo 28
  new RegExp(`(?:${INIZIO}(?<g>\\d{1,2})[\\s/.\\-]*)?(?<![A-Z])(?<m>${Object.keys(MESI).join('|')})[A-Z]*[\\s/.\\-]*(?<a>20\\d\\d|\\d\\d)${FINE}`, 'g'),
];

const cifre = (t: string) => t.replace(/O/g, '0').replace(/[IL|]/g, '1');

/** Solo date che esistono. */
export function leggiDate(testo: string): string[] {
  const trovate = new Set<string>();
  for (const forma of FORME) for (const { groups, 0: scritto } of testo.toUpperCase().matchAll(forma)) {
    const { g, m = '', a = '' } = groups!;
    if ((scritto.match(/\d/g) ?? []).length < 2) continue;
    const mese = `${cifre(a).padStart(4, '20')}-${MESI[m] ?? cifre(m).padStart(2, '0')}`;
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mese)) continue;
    const data = g ? `${mese}-${cifre(g).padStart(2, '0')}` : mese;
    if (!g || (data > `${mese}-00` && data <= fineMese(mese))) trovate.add(data);
  }
  return [...trovate];
}

/** Oltre questa durata è quasi certamente un errore di lettura. */
const ANNI = 6;

/** Una data si compila da sola solo se è l'unica, letta uguale almeno due volte, non passata e non troppo lontana. */
export function valutaDate(letture: string[], oggi: string): DateLette {
  const volte = new Map<string, number>();
  for (const testo of letture) for (const data of leggiDate(testo)) volte.set(data, (volte.get(data) ?? 0) + 1);
  const possibili = [...volte.keys()].sort();
  const [sola] = possibili;
  const limite = `${Number(oggi.slice(0, 4)) + ANNI}${oggi.slice(4)}`;
  const certa = possibili.length === 1 && volte.get(sola!)! > 1 && sola! >= oggi.slice(0, sola!.length) && sola! <= limite;
  return { certa: certa ? sola! : '', possibili };
}

const parole = (testo: string) => semplice(testo).split(/[^a-z0-9]+/).filter((p) => p.length > 2);

/** Lettere da cambiare per passare da una parola all'altra. */
function distanza(a: string, b: string): number {
  let riga = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nuova = [i];
    for (let j = 1; j <= b.length; j++) nuova.push(Math.min(riga[j]! + 1, nuova[j - 1]! + 1, riga[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    riga = nuova;
  }
  return riga[b.length]!;
}

/** I nomi dell'elenco più vicini al testo, dal più probabile. Serve almeno la prima parola del nome. */
export function nomiSimili(nomi: Iterable<string>, testo: string): string[] {
  const lette = [...new Set(parole(testo))];
  const viste = new Map<string, number>();
  /** Lettere riconosciute di una parola del nome, zero se non c'è. */
  const valore = (parola: string) => {
    let v = viste.get(parola);
    if (v === undefined) {
      const errori = Math.floor(parola.length / 5);
      v = 0;
      for (const l of lette) if (Math.abs(l.length - parola.length) <= errori) {
        const d = l === parola ? 0 : distanza(l, parola);
        if (d <= errori) v = Math.max(v, parola.length - 2 * d);
      }
      viste.set(parola, v);
    }
    return v;
  };
  const punti: [number, string][] = [];
  for (const nome of nomi) {
    const [prima, ...altre] = parole(nome);
    const base = prima ? valore(prima) : 0;
    if (base > 0) punti.push([altre.reduce((s, p) => s + (valore(p) || -p.length), base), nome]);
  }
  return punti.sort((a, b) => b[0] - a[0] || a[1].length - b[1].length || (a[1] < b[1] ? -1 : 1)).slice(0, 5).map(([, nome]) => nome);
}
