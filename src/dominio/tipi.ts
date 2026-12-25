export interface Profilo {
  id: string;
  nome: string;
  tipo: 'persona' | 'animale';
  colore: string;
}

export type Categoria = 'farmaco' | 'integratore' | 'veterinario';

export interface Medicinale {
  id: string;
  nome: string;
  principio: string;
  scopo: string;
  categoria: Categoria;
  note: string;
  forma: string;
  /** Unica per dosi e confezioni: non esistono conversioni. */
  unita: string;
  contaScorta: boolean;
  aic: string;
  /** Millesimi, scelta dall'utente per le terapie al bisogno. */
  soglia: number | null;
  archiviato: boolean;
}

export interface Confezione {
  id: string;
  medicinale: string;
  /** Ultimo giorno in cui è valida. */
  scadenza: string;
  lotto: string;
  iniziale: number | null;
  residua: number | null;
  rimossa: boolean;
}

export type Frequenza =
  | { tipo: 'giornaliera'; orari: string[] }
  | { tipo: 'settimana'; giorni: number[]; orari: string[] }
  | { tipo: 'alterni'; dal: string; orari: string[] }
  | { tipo: 'mese'; giorno: number; orari: string[] }
  | { tipo: 'ore'; ore: number; prima: number; conta: 'previsto' | 'effettivo' }
  | { tipo: 'bisogno' };

export interface Terapia {
  id: string;
  /** Collega le versioni successive della stessa terapia. */
  serie: string;
  profilo: string;
  medicinale: string;
  dose: number;
  frequenza: Frequenza;
  da: number;
  /** Istante escluso; null se non ha una fine. */
  a: number | null;
}

export interface Scarico {
  confezione: string;
  quantita: number;
}

/** Una dose toccata dall'utente. Quelle solo previste si calcolano e non si salvano. */
export interface Dose {
  id: string;
  terapia: string;
  /** Progressivo, solo per "ogni X ore". */
  numero: number | null;
  previsto: number;
  effettivo: number | null;
  /** Quando l'utente l'ha segnata presa o saltata. */
  segnata: number | null;
  stato: 'aperta' | 'presa' | 'saltata';
  rimandata: number | null;
  quantita: number;
  scarichi: Scarico[];
  /** Parte della dose che la scorta non copriva. */
  mancante: number;
}

export interface Dati {
  profili: Profilo[];
  medicinali: Medicinale[];
  confezioni: Confezione[];
  terapie: Terapia[];
  dosi: Dose[];
}

/** 'secondo' è ogni richiamo di una dose non segnata: il nome resta quello già salvato sui telefoni. */
export type TipoAvviso = 'dose' | 'secondo' | 'riepilogo' | 'rinnovo' | 'prova';

/** Un avviso da ricevere. Il server ne conosce solo identificativo e orario. */
export interface Promemoria {
  id: string;
  tipo: TipoAvviso;
  quando: number;
  terapia: string | null;
  dose: string | null;
  /** Orario previsto della dose, senza rinvii. */
  previsto: number | null;
  /** Il server l'ha accettato. */
  inviato: boolean;
  ricevuto: number | null;
}
