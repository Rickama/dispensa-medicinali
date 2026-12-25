import { GIORNO } from './promemoria';
import { scortaFinisce, scortaValida, statoScadenza } from './scorte';
import { dataDi } from './tempo';
import type { Dati, Medicinale, Terapia } from './tipi';

export interface Avviso {
  tipo: 'scaduta' | 'entro7' | 'entro30' | 'scorta' | 'soglia';
  medicinale: Medicinale;
  data: string | null;
}

export const inCorso = (t: Terapia, adesso: number): boolean => t.da <= adesso && (t.a === null || t.a > adesso);

export function avvisi(dati: Dati, adesso: number): Avviso[] {
  const oggi = dataDi(adesso);
  return dati.medicinali.flatMap((medicinale): Avviso[] => {
    if (medicinale.archiviato) return [];
    const confezioni = dati.confezioni.filter((c) => c.medicinale === medicinale.id && !c.rimossa);
    const terapie = dati.terapie.filter((t) => t.medicinale === medicinale.id);
    const trovati = confezioni
      .filter((c) => c.residua !== 0)
      .flatMap((c): Avviso[] => {
        const tipo = statoScadenza(c.scadenza, oggi);
        return tipo === 'valida' ? [] : [{ tipo, medicinale, data: c.scadenza }];
      });
    if (!medicinale.contaScorta) return trovati;
    const finisce = scortaFinisce(confezioni, terapie, dati.dosi, adesso);
    if (finisce) return [...trovati, { tipo: 'scorta', medicinale, data: finisce }];
    const alBisogno = terapie.some((t) => t.frequenza.tipo === 'bisogno' && inCorso(t, adesso));
    if (alBisogno && medicinale.soglia !== null && scortaValida(confezioni, oggi) <= medicinale.soglia) {
      trovati.push({ tipo: 'soglia', medicinale, data: null });
    }
    return trovati;
  });
}

export const serveBackup = (ciSonoDati: boolean, ultimo: number | null, adesso: number): boolean =>
  ciSonoDati && (ultimo === null || adesso - ultimo >= 30 * GIORNO);
