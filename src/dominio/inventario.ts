import { statoScadenza } from './scorte';
import type { Categoria, Confezione, Medicinale } from './tipi';

/** I campi vuoti non filtrano. */
export interface Filtro {
  testo: string;
  categoria: Categoria | '';
  stato: 'inScadenza' | 'scaduti' | '';
}

/** Senza maiuscole e accenti. */
export const semplice = (testo: string) => testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function filtra(medicinali: Medicinale[], confezioni: Confezione[], filtro: Filtro, oggi: string): Medicinale[] {
  const testo = semplice(filtro.testo);
  const corrisponde = (c: Confezione) => {
    const stato = statoScadenza(c.scadenza, oggi);
    return filtro.stato === 'scaduti' ? stato === 'scaduta' : stato === 'entro7' || stato === 'entro30';
  };
  return medicinali.filter(
    (m) =>
      (semplice(m.nome).includes(testo) || semplice(m.principio).includes(testo)) &&
      (!filtro.categoria || m.categoria === filtro.categoria) &&
      (!filtro.stato || confezioni.some((c) => c.medicinale === m.id && !c.rimossa && c.residua !== 0 && corrisponde(c))),
  );
}
