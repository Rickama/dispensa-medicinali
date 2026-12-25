/** Scadenze e scorte. Una confezione scaduta non viene mai usata. */
import { dataDi, giorniTra, ORA } from './tempo';
import { doseAperta, dosiPreviste } from './terapie';
import type { Confezione, Dose, Scarico, Terapia } from './tipi';

export type StatoScadenza = 'scaduta' | 'entro7' | 'entro30' | 'valida';

export function statoScadenza(scadenza: string, oggi: string): StatoScadenza {
  const giorni = giorniTra(oggi, scadenza);
  if (giorni < 0) return 'scaduta';
  if (giorni <= 7) return 'entro7';
  return giorni <= 30 ? 'entro30' : 'valida';
}

const usabili = (confezioni: Confezione[], oggi: string) =>
  confezioni
    .filter((c) => !c.rimossa && (c.residua ?? 0) > 0 && c.scadenza >= oggi)
    .sort((a, b) => (a.scadenza < b.scadenza ? -1 : a.scadenza > b.scadenza ? 1 : a.id < b.id ? -1 : 1));

export const scortaValida = (confezioni: Confezione[], oggi: string): number =>
  usabili(confezioni, oggi).reduce((somma, c) => somma + c.residua!, 0);

export function scala(confezioni: Confezione[], quantita: number, oggi: string): { scarichi: Scarico[]; mancante: number } {
  const scarichi: Scarico[] = [];
  let mancante = quantita;
  for (const c of usabili(confezioni, oggi)) {
    if (mancante === 0) break;
    const parte = Math.min(mancante, c.residua!);
    scarichi.push({ confezione: c.id, quantita: parte });
    mancante -= parte;
  }
  return { scarichi, mancante };
}

function consumi(t: Terapia, dosi: Dose[], da: number, a: number): { quando: number; quantita: number }[] {
  const sue = dosi.filter((d) => d.terapia === t.id);
  let previste = dosiPreviste(t, sue, da, a);
  const aperta = doseAperta(t, sue);
  if (aperta && t.frequenza.tipo === 'ore') {
    // Suppone che da qui in poi le dosi siano prese in orario.
    const puntuale: Terapia = { ...t, frequenza: { ...t.frequenza, conta: 'previsto', prima: aperta.previsto } };
    previste = dosiPreviste(puntuale, [], da, a);
  }
  const gestite = new Set(sue.filter((d) => d.stato !== 'aperta' || d.rimandata !== null).map((d) => d.id));
  return [
    ...previste.filter((p) => aperta !== null || !gestite.has(p.id)).map((p) => p.previsto),
    ...(aperta ? [] : sue.filter((d) => d.stato === 'aperta' && d.rimandata! >= da && d.rimandata! < a).map((d) => d.rimandata!)),
  ].map((quando) => ({ quando, quantita: t.dose }));
}

/** Primo giorno, entro quelli indicati, in cui la scorta non copre le dosi previste. */
export function scortaFinisce(confezioni: Confezione[], terapie: Terapia[], dosi: Dose[], adesso: number, giorni = 7): string | null {
  const residue = confezioni.map((c) => ({ ...c }));
  const previsti = terapie
    .flatMap((t) => consumi(t, dosi, adesso, adesso + giorni * 24 * ORA))
    .sort((a, b) => a.quando - b.quando);
  for (const { quando, quantita } of previsti) {
    const { scarichi, mancante } = scala(residue, quantita, dataDi(quando));
    if (mancante > 0) return dataDi(quando);
    for (const s of scarichi) residue.find((c) => c.id === s.confezione)!.residua! -= s.quantita;
  }
  return null;
}
