/** Ricerca nell'elenco pubblico AIFA, ridotto da `strumenti/riduci-aifa.mjs`: una confezione per riga, in ordine di codice. */
import { semplice } from './inventario';
import type { Medicinale } from './tipi';

export interface VoceAifa {
  aic: string;
  nome: string;
  /** Dosaggio e contenuto ufficiali: solo da leggere, l'app non ne ricava numeri. */
  descrizione: string;
  forma: string;
  principio: string;
}

const A_CAPO = 10;

/** Per bisezione sui byte: l'elenco è di 23 MB e trasformarlo tutto in testo peserebbe troppo sul telefono. */
export function cercaAic(elenco: Uint8Array, aic: string): VoceAifa | null {
  const testo = new TextDecoder();
  let da = 0;
  let a = elenco.length;
  while (da < a) {
    const meta = (da + a) >> 1;
    const inizio = meta === 0 ? 0 : elenco.lastIndexOf(A_CAPO, meta - 1) + 1;
    const trovato = elenco.indexOf(A_CAPO, meta);
    const fine = trovato < 0 ? elenco.length : trovato;
    const riga = testo.decode(elenco.subarray(inizio, fine));
    const codice = riga.slice(0, 9);
    if (codice === aic) {
      const [, nome = '', descrizione = '', forma = '', principio = ''] = riga.split('\t');
      return { aic, nome, descrizione, forma, principio };
    }
    if (codice < aic) da = fine + 1;
    else a = inizio;
  }
  return null;
}

/** Medicinali che potrebbero essere lo stesso con un altro dosaggio: la scelta resta all'utente. */
export function simili(medicinali: Medicinale[], nome: string): Medicinale[] {
  const prima = (n: string) => semplice(n).split(/\s+/)[0];
  const cercata = prima(nome);
  return cercata ? medicinali.filter((m) => prima(m.nome) === cercata) : [];
}
