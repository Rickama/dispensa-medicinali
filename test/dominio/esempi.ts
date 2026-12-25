import type { Confezione, Dose, Frequenza, Terapia } from '../../src/dominio/tipi';
import { istante } from '../../src/dominio/tempo';

export const terapia = (frequenza: Frequenza, altro: Partial<Terapia> = {}): Terapia => ({
  id: 't', serie: 's', profilo: 'p', medicinale: 'm', dose: 1000, frequenza, da: istante('2026-12-01', '00:00'), a: null, ...altro,
});
export const dose = (altro: Partial<Dose> & Pick<Dose, 'id' | 'previsto'>): Dose => ({
  terapia: 't', numero: null, effettivo: null, segnata: null, stato: 'aperta', rimandata: null, quantita: 1000, scarichi: [], mancante: 0, ...altro,
});
export const confezione = (id: string, scadenza: string, residua: number | null, altro: Partial<Confezione> = {}): Confezione => ({
  id, medicinale: 'm', scadenza, lotto: '', iniziale: residua, residua, rimossa: false, ...altro,
});
