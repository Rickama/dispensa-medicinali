/** Ricava dai dati gli avvisi dei prossimi 30 giorni. Il server ne riceve solo gli orari. */
import { inCorso } from './avvisi';
import { GIORNI_IN_CODA, GIORNO, MINUTO } from './promemoria';
import { scortaFinisce, scortaValida } from './scorte';
import { dataDi, istante, piuGiorni } from './tempo';
import { doseAperta, dosiPreviste } from './terapie';
import type { Dati, Promemoria } from './tipi';

export type Programmato = Pick<Promemoria, 'tipo' | 'quando' | 'terapia' | 'dose' | 'previsto'>;

/** Se la dose non è segnata, l'avviso si ripete dopo questi tempi. */
const RICHIAMI = [5 * MINUTO, 10 * MINUTO, 15 * MINUTO];
/** Giorni di promemoria rimasti quando si chiede di aprire l'app. */
export const GIORNI_RINNOVO = 7;
const alleNove = (data: string) => istante(data, '09:00');

/** Qualcosa da dire nel riepilogo delle 9:00, a partire da `dal`. */
export interface Evento {
  chiave: string;
  dal: number;
  medicinale: string;
  tipo: 'scadenza' | 'scorta' | 'soglia';
  data: string | null;
}

export function eventi(dati: Dati, adesso: number): Evento[] {
  const oggi = dataDi(adesso);
  return dati.medicinali.flatMap((m): Evento[] => {
    if (m.archiviato) return [];
    const confezioni = dati.confezioni.filter((c) => c.medicinale === m.id && !c.rimossa);
    const trovati = confezioni
      .filter((c) => c.residua !== 0 && c.scadenza >= oggi)
      .flatMap((c) =>
        [30, 7].map((giorni): Evento => ({
          chiave: `scadenza|${c.id}|${giorni}`, dal: alleNove(piuGiorni(c.scadenza, -giorni)), medicinale: m.id, tipo: 'scadenza', data: c.scadenza,
        })),
      );
    if (!m.contaScorta) return trovati;
    const terapie = dati.terapie.filter((t) => t.medicinale === m.id);
    const finisce = scortaFinisce(confezioni, terapie, dati.dosi, adesso, GIORNI_IN_CODA + 7);
    if (finisce) trovati.push({ chiave: `scorta|${m.id}`, dal: alleNove(piuGiorni(finisce, -7)), medicinale: m.id, tipo: 'scorta', data: finisce });
    const alBisogno = terapie.some((t) => t.frequenza.tipo === 'bisogno' && inCorso(t, adesso));
    if (alBisogno && m.soglia !== null && scortaValida(confezioni, oggi) <= m.soglia) {
      trovati.push({ chiave: `soglia|${m.id}`, dal: adesso, medicinale: m.id, tipo: 'soglia', data: null });
    }
    return trovati;
  });
}

export function programmati(dati: Dati, adesso: number, mostrati: string[]): Programmato[] {
  const limite = adesso + GIORNI_IN_CODA * GIORNO;
  const futuro = (ms: number) => ms > adesso && ms < limite;
  const avvisi: Programmato[] = [];
  let prosegue = false;

  for (const t of dati.terapie) {
    if (t.frequenza.tipo === 'bisogno') continue;
    const sue = dati.dosi.filter((d) => d.terapia === t.id);
    const registrate = new Map(sue.map((d) => [d.id, d]));
    const orari = new Map(
      dosiPreviste(t, sue, adesso - Math.max(...RICHIAMI), limite)
        .filter((p) => (registrate.get(p.id)?.stato ?? 'aperta') === 'aperta')
        .map((p) => [p.id, { previsto: p.previsto, orario: p.previsto }]),
    );
    for (const d of sue) if (d.stato === 'aperta' && d.rimandata !== null) orari.set(d.id, { previsto: d.previsto, orario: d.rimandata });
    for (const [dose, { previsto, orario }] of orari) {
      const riga = { terapia: t.id, dose, previsto };
      if (futuro(orario)) avvisi.push({ ...riga, tipo: 'dose', quando: orario });
      for (const dopo of RICHIAMI) if (futuro(orario + dopo)) avvisi.push({ ...riga, tipo: 'secondo', quando: orario + dopo });
    }
    prosegue ||= t.a === null || t.a > limite;
  }

  const vuoto = { terapia: null, dose: null, previsto: null };
  const oggi = dataDi(adesso);
  const prossime = alleNove(oggi) > adesso ? oggi : piuGiorni(oggi, 1);
  const giorni = new Set<string>();
  for (const e of eventi(dati, adesso)) {
    if (mostrati.includes(e.chiave)) continue;
    const giorno = e.dal > adesso ? dataDi(e.dal) : prossime;
    // Una confezione che scade prima delle prossime 9:00 non è più "in scadenza".
    if (e.tipo !== 'scadenza' || e.data! >= giorno) giorni.add(giorno);
  }
  for (const giorno of [...giorni].filter((g) => futuro(alleNove(g)))) avvisi.push({ ...vuoto, tipo: 'riepilogo', quando: alleNove(giorno) });
  if (prosegue) avvisi.push({ ...vuoto, tipo: 'rinnovo', quando: alleNove(piuGiorni(oggi, GIORNI_IN_CODA - GIORNI_RINNOVO)) });
  return avvisi.sort((a, b) => a.quando - b.quando);
}

/** L'avviso corrisponde ancora a una dose da segnare, a quell'orario? */
export function ancoraValido(riga: Programmato, dati: Dati): boolean {
  if (riga.tipo !== 'dose' && riga.tipo !== 'secondo') return true;
  const t = dati.terapie.find((x) => x.id === riga.terapia);
  if (!t || riga.previsto === null) return false;
  const registrata = dati.dosi.find((d) => d.id === riga.dose);
  if (registrata && registrata.stato !== 'aperta') return false;
  if (!registrata) {
    if (riga.previsto < t.da || (t.a !== null && riga.previsto >= t.a)) return false;
    if (t.frequenza.tipo === 'ore' && t.frequenza.conta === 'effettivo') {
      const aperta = doseAperta(t, dati.dosi);
      if (aperta?.id !== riga.dose || aperta?.previsto !== riga.previsto) return false;
    }
  }
  const orario = registrata?.rimandata ?? riga.previsto;
  return riga.tipo === 'dose' ? riga.quando === orario : RICHIAMI.includes(riga.quando - orario);
}
