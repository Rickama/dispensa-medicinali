/** Testo di una notifica, composto sul telefono nel momento in cui arriva. */
import { ancoraValido, eventi, GIORNI_RINNOVO } from './avvisi-programmati';
import { conUnita } from './quantita';
import { dataDi, oraDi, piuGiorni } from './tempo';
import type { Dati, Promemoria } from './tipi';

export interface Notifica {
  titolo: string;
  corpo: string;
  /** Una notifica con la stessa etichetta sostituisce la precedente. */
  tag: string;
  /** Novità su scorte e scadenze da non ripetere. */
  mostrate: string[];
}

const giornoMese = (data: string) => data.split('-').reverse().join('/');

export function componi(riga: Promemoria, dati: Dati, adesso: number, mostrati: string[]): Notifica {
  const base = { titolo: 'Armadietto', tag: riga.id, mostrate: [] as string[] };
  switch (riga.tipo) {
    case 'prova':
      return { ...base, corpo: `Prova delle ${oraDi(riga.quando)}: testo letto dal telefono.` };
    case 'rinnovo':
      return { ...base, corpo: `Apri Armadietto con la rete: i promemoria finiscono il ${giornoMese(piuGiorni(dataDi(riga.quando), GIORNI_RINNOVO))}.` };
    case 'riepilogo': {
      const nuovi = eventi(dati, adesso).filter((e) => e.dal <= adesso && !mostrati.includes(e.chiave));
      const righe = nuovi.map((e) => {
        const nome = dati.medicinali.find((m) => m.id === e.medicinale)!.nome;
        if (e.tipo === 'scadenza') return `${nome}: scade il ${giornoMese(e.data!)}`;
        return e.tipo === 'scorta' ? `${nome}: la scorta non copre le dosi dal ${giornoMese(e.data!)}` : `${nome}: scorta sotto la soglia scelta`;
      });
      const corpo = [...new Set(righe)].join('\n') || "Niente di nuovo su scorte e scadenze: apri l'app per i dettagli.";
      return { ...base, titolo: 'Scorte e scadenze', corpo, mostrate: nuovi.map((e) => e.chiave) };
    }
    case 'dose':
    case 'secondo': {
      const registrata = dati.dosi.find((d) => d.id === riga.dose);
      const orario = riga.tipo === 'dose' ? riga.quando : (registrata?.rimandata ?? riga.previsto!);
      const data = dataDi(orario) === dataDi(adesso) ? '' : `${giornoMese(dataDi(orario)).slice(0, 5)} `;
      const t = dati.terapie.find((x) => x.id === riga.terapia);
      const m = dati.medicinali.find((x) => x.id === t?.medicinale);
      const p = dati.profili.find((x) => x.id === t?.profilo);
      const intestazione = { ...base, tag: riga.dose!, titolo: `${p?.nome ?? 'Armadietto'} · ${data}${oraDi(orario)}` };
      const stato = registrata?.stato;
      if (m && (stato === 'presa' || stato === 'saltata')) return { ...intestazione, corpo: `${m.nome}: già registrata.` };
      if (!t || !m || !ancoraValido(riga, dati)) {
        return { ...intestazione, corpo: "Questo promemoria non è più valido: la terapia o l'orario è cambiato. Controlla nell'app." };
      }
      return { ...intestazione, corpo: `${riga.tipo === 'secondo' ? 'Non ancora segnata: ' : ''}${m.nome}, ${conUnita(t.dose, m.unita)}` };
    }
  }
}
