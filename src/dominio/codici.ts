/** Ricava scadenza, lotto e codice AIC da ciò che è scritto nei codici delle confezioni. */
import { fineMese } from './tempo';

/** I campi mancanti sono vuoti. */
export interface DatiCodice {
  scadenza: string;
  lotto: string;
  aic: string;
}

const SEPARATORE = '\u001d';
/** Campi GS1 a lunghezza fissa. */
const FISSI: Record<string, number> = { '00': 18, '01': 14, '02': 14, '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6, '20': 2 };
/** Campi variabili ammessi sui medicinali: lotto, serie, dati aggiuntivi e codici nazionali. Lunghezza massima. */
const VARIABILI: Record<string, number> = { '10': 20, '21': 20, '240': 30, '710': 20, '711': 20, '712': 20, '713': 20, '714': 20, '715': 20, '716': 20, '717': 20 };
// Campi interni dei produttori: si saltano.
for (let n = 90; n <= 99; n++) VARIABILI[n] = n === 90 ? 30 : 90;

function dataGs1(aammgg: string): string | null {
  const [, aa, mm, gg] = /^(\d\d)(0[1-9]|1[0-2])(\d\d)$/.exec(aammgg) ?? [];
  if (!aa) return null;
  const mese = `20${aa}-${mm}`;
  const ultimo = fineMese(mese);
  // "00": è indicato solo il mese.
  if (gg === '00') return ultimo;
  const data = `${mese}-${gg}`;
  return data <= ultimo ? data : null;
}

/** Se un pezzo non torna si scarta tutto: meglio nessun dato che una scadenza sbagliata. */
export function leggiGs1(testo: string): DatiCodice | null {
  const campi = new Map<string, string>();
  let i = 0;
  while (i < testo.length) {
    if (testo[i] === SEPARATORE) {
      i++;
      continue;
    }
    const campo = [testo.slice(i, i + 2), testo.slice(i, i + 3)].find((c) => c in FISSI || c in VARIABILI);
    if (!campo || campi.has(campo)) return null;
    i += campo.length;
    const fisso = FISSI[campo];
    const separatore = testo.indexOf(SEPARATORE, i);
    const fine = fisso ? i + fisso : separatore < 0 ? testo.length : separatore;
    const valore = testo.slice(i, fine);
    if (fisso ? !/^\d+$/.test(valore) || valore.length !== fisso : valore.length === 0 || valore.length > VARIABILI[campo]!) return null;
    campi.set(campo, valore);
    i = fine;
  }
  const scadenza = campi.has('17') ? dataGs1(campi.get('17')!) : '';
  const lotto = campi.get('10') ?? '';
  const aic = campi.get('716') ?? '';
  if (scadenza === null || (aic && !/^\d{9}$/.test(aic))) return null;
  return scadenza || lotto || aic ? { scadenza, lotto, aic } : null;
}

/** Il lettore converte già il bollino (Code 32) in "A" e 9 cifre. */
export function leggiBollino(testo: string): DatiCodice | null {
  const aic = /^A(\d{9})$/.exec(testo)?.[1];
  return aic ? { scadenza: '', lotto: '', aic } : null;
}

/** L'ultima cifra controlla le altre: quelle di posto pari si raddoppiano, sommandone le cifre. */
export function aicValido(aic: string): boolean {
  if (!/^\d{9}$/.test(aic)) return false;
  const somma = [...aic.slice(0, 8)].reduce((s, c, i) => {
    const n = Number(c) * (i % 2 ? 2 : 1);
    return s + (n > 9 ? n - 9 : n);
  }, 0);
  return somma % 10 === Number(aic[8]);
}
