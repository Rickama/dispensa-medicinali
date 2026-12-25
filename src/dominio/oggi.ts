/** Cosa mostrare nella schermata Oggi. */
import { MINUTO } from './promemoria';
import { dataDi, istante, piuGiorni } from './tempo';
import { doseAperta, dosiPreviste, type Prevista } from './terapie';
import type { Dose, Terapia } from './tipi';

export interface VoceOggi {
  prevista: Prevista;
  terapia: Terapia;
  /** Orario rimandato, se c'è, altrimenti quello previsto. */
  orario: number;
  stato: Dose['stato'];
  registrata: Dose | null;
  /** Viene da un giorno precedente. */
  prima: boolean;
}

export function dosiDiOggi(terapie: Terapia[], dosi: Dose[], adesso: number): VoceOggi[] {
  const oggi = dataDi(adesso);
  const inizioOggi = istante(oggi, '00:00');
  const inizioIeri = istante(piuGiorni(oggi, -1), '00:00');
  const fineOggi = istante(piuGiorni(oggi, 1), '00:00');

  const voci = terapie.flatMap((terapia) => {
    if (terapia.frequenza.tipo === 'bisogno') return [];
    const sue = dosi.filter((d) => d.terapia === terapia.id);
    const registrate = new Map(sue.map((d) => [d.id, d]));
    const previste = new Map<string, Prevista>();
    for (const d of sue) previste.set(d.id, { id: d.id, numero: d.numero, previsto: d.previsto });
    for (const p of dosiPreviste(terapia, sue, inizioIeri, fineOggi)) previste.set(p.id, p);
    // Blocca la successiva, quindi resta visibile anche se è vecchia, finché la terapia è in corso.
    const bloccante = terapia.a === null || terapia.a > adesso ? doseAperta(terapia, sue) : null;
    if (bloccante) previste.set(bloccante.id, bloccante);

    return [...previste.values()].flatMap((prevista): VoceOggi[] => {
      const registrata = registrate.get(prevista.id) ?? null;
      const stato = registrata?.stato ?? 'aperta';
      const { previsto } = prevista;
      const visibile =
        (previsto >= inizioOggi && previsto < fineOggi) ||
        (registrata?.segnata != null && registrata.segnata >= inizioOggi) ||
        (stato === 'aperta' &&
          previsto < fineOggi &&
          (previsto >= inizioIeri || registrata?.rimandata != null || prevista.id === bloccante?.id));
      if (!visibile) return [];
      return [{ prevista, terapia, orario: registrata?.rimandata ?? previsto, stato, registrata, prima: previsto < inizioOggi }];
    });
  });
  return voci.sort((a, b) => Number(b.prima) - Number(a.prima) || a.orario - b.orario);
}

/** Trenta minuti dopo l'orario previsto o, se è già passato, dopo adesso. */
export const orarioRinviato = (orario: number, adesso: number): number =>
  Math.ceil(Math.max(orario, adesso) / MINUTO) * MINUTO + 30 * MINUTO;
