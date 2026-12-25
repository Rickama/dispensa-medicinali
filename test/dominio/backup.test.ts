import { describe, expect, it } from 'vitest';
import { creaBackup, leggiBackup } from '../../src/dominio/backup';
import type { Dati } from '../../src/dominio/tipi';
import { confezione, dose, terapia } from './esempi';

const dati = (): Dati => ({
  profili: [{ id: 'p', nome: 'Persona A', tipo: 'persona', colore: '#b23c17' }],
  medicinali: [{ id: 'm', nome: 'Medicinale X', principio: '', scopo: '', categoria: 'farmaco', note: '', forma: '', unita: 'compresse', contaScorta: true, aic: '', soglia: null, archiviato: false }],
  confezioni: [confezione('c', '2027-01-31', 9000)],
  terapie: [
    terapia({ tipo: 'giornaliera', orari: ['08:00'] }),
    terapia({ tipo: 'settimana', giorni: [1, 7], orari: ['08:00'] }, { id: 't2' }),
    terapia({ tipo: 'alterni', dal: '2026-12-25', orari: ['08:00'] }, { id: 't3' }),
    terapia({ tipo: 'mese', giorno: 31, orari: ['08:00'] }, { id: 't4' }),
    terapia({ tipo: 'ore', ore: 8, prima: 0, conta: 'effettivo' }, { id: 't5' }),
    terapia({ tipo: 'bisogno' }, { id: 't6' }),
  ],
  dosi: [dose({ id: 't|2026-12-25T08:00', previsto: 1, stato: 'presa', effettivo: 2, segnata: 3, scarichi: [{ confezione: 'c', quantita: 1000 }] })],
});
const guasta = (modifica: (d: any) => void) => {
  const b = JSON.parse(creaBackup(dati(), 5));
  modifica(b);
  return leggiBackup(JSON.stringify(b));
};

describe('backup', () => {
  it('restituisce gli stessi dati', () => expect(leggiBackup(creaBackup(dati(), 5))).toEqual({ dati: dati(), creato: 5 }));
  it('rifiuta file che non sono backup', () => {
    for (const testo of ['', '{', 'null', '[]', '{"formato":"altro"}']) expect(leggiBackup(testo)).toHaveProperty('errore');
  });
  it('rifiuta una versione più recente e lo spiega', () => {
    expect(guasta((b) => (b.versione = 2))).toEqual({ errore: expect.stringContaining('più recente') });
  });
  it.each<[string, (b: any) => void]>([
    ['archivio mancante', (b) => delete b.dati.dosi],
    ['quantità decimale', (b) => (b.dati.confezioni[0].residua = 1.5)],
    ['quantità negativa', (b) => (b.dati.confezioni[0].residua = -1)],
    ['data impossibile', (b) => (b.dati.confezioni[0].scadenza = '2027-02-31')],
    ['orario impossibile', (b) => (b.dati.terapie[0].frequenza.orari = ['25:00'])],
    ['senza orari', (b) => (b.dati.terapie[0].frequenza.orari = [])],
    ['zero ore', (b) => (b.dati.terapie[4].frequenza.ore = 0)],
    ['frequenza ignota', (b) => (b.dati.terapie[0].frequenza.tipo = 'boh')],
    ['profilo inesistente', (b) => (b.dati.terapie[0].profilo = 'z')],
    ['medicinale inesistente', (b) => (b.dati.confezioni[0].medicinale = 'z')],
    ['terapia inesistente', (b) => (b.dati.dosi[0].terapia = 'z')],
    ['confezione inesistente', (b) => (b.dati.dosi[0].scarichi[0].confezione = 'z')],
    ['presa senza orario', (b) => (b.dati.dosi[0].effettivo = null)],
    ['identificativo doppio', (b) => b.dati.profili.push(b.dati.profili[0])],
    ['colore non valido', (b) => (b.dati.profili[0].colore = 'url(x)')],
  ])('rifiuta: %s', (_, modifica) => expect(guasta(modifica)).toHaveProperty('errore'));
});
