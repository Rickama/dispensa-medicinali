import { describe, expect, it } from 'vitest';
import { ancoraValido, programmati } from '../../src/dominio/avvisi-programmati';
import { dataDi, istante, oraDi } from '../../src/dominio/tempo';
import { componi } from '../../src/dominio/testi';
import type { Confezione, Dati, Dose, Medicinale, Promemoria, Terapia } from '../../src/dominio/tipi';
import { confezione, dose, terapia } from './esempi';

const alle = (ora: string, data = '2026-12-25') => istante(data, ora);
const adesso = alle('12:00');
const medicinale: Medicinale = {
  id: 'm', nome: 'Medicinale X', principio: '', scopo: '', categoria: 'farmaco', note: '', forma: '', unita: 'compresse', contaScorta: true, aic: '', soglia: null, archiviato: false,
};
const dati = (terapie: Terapia[], dosi: Dose[] = [], confezioni: Confezione[] = [confezione('c', '2028-12-31', 900_000)], altro: Partial<Medicinale> = {}): Dati => ({
  profili: [{ id: 'p', nome: 'Persona A', tipo: 'persona', colore: '#000000' }], medicinali: [{ ...medicinale, ...altro }], confezioni, terapie, dosi,
});
const vedi = (d: Dati, quando = adesso, mostrati: string[] = []) =>
  programmati(d, quando, mostrati).filter((a) => a.tipo !== 'rinnovo').map((a) => `${a.tipo} ${dataDi(a.quando).slice(5)} ${oraDi(a.quando)}`);

const sera = terapia({ tipo: 'giornaliera', orari: ['20:00'] }, { a: istante('2026-12-27', '00:00') });
const id = 't|2026-12-25T20:00';

describe('avvisi delle dosi', () => {
  it('uno all’orario e uno 30 minuti dopo', () => {
    expect(vedi(dati([sera]))).toEqual(['dose 12-25 20:00', 'secondo 12-25 20:30', 'dose 12-26 20:00', 'secondo 12-26 20:30']);
  });
  it('una dose già segnata, anche in anticipo, non ne ha', () => {
    for (const stato of ['presa', 'saltata'] as const) {
      const d = dose({ id, previsto: alle('20:00'), stato, effettivo: adesso, segnata: adesso });
      expect(vedi(dati([sera], [d]))).toEqual(['dose 12-26 20:00', 'secondo 12-26 20:30']);
    }
  });
  it('una dose rimandata li sposta entrambi, anche oltre la mezzanotte e la fine della terapia', () => {
    const d = dose({ id: 't|2026-12-26T20:00', previsto: alle('20:00', '2026-12-26'), rimandata: alle('23:45', '2026-12-26') });
    expect(vedi(dati([sera], [d])).slice(2)).toEqual(['dose 12-26 23:45', 'secondo 12-27 00:15']);
  });
  it('dopo l’orario resta solo il secondo avviso', () => {
    expect(vedi(dati([sera]), alle('20:10')).slice(0, 2)).toEqual(['secondo 12-25 20:30', 'dose 12-26 20:00']);
    expect(vedi(dati([sera]), alle('20:30'))[0]).toBe('dose 12-26 20:00');
  });
  it('dall’orario effettivo avvisa solo per la dose aperta', () => {
    const ore = terapia({ tipo: 'ore', ore: 8, prima: alle('14:00'), conta: 'effettivo' });
    expect(vedi(dati([ore]))).toEqual(['dose 12-25 14:00', 'secondo 12-25 14:30']);
    const presa = dose({ id: 't|0', numero: 0, previsto: alle('14:00'), stato: 'presa', effettivo: alle('11:00'), segnata: adesso });
    expect(vedi(dati([ore], [presa]))).toEqual(['dose 12-25 19:00', 'secondo 12-25 19:30']);
  });
  it('al bisogno non avvisa', () => expect(programmati(dati([terapia({ tipo: 'bisogno' })]), adesso, [])).toEqual([]));
  it('copre 30 giorni e segue l’orologio nel cambio dell’ora', () => {
    const t = terapia({ tipo: 'giornaliera', orari: ['08:00'] });
    const marzo = istante('2027-03-20', '12:00');
    const dosi = programmati(dati([t]), marzo, []).filter((a) => a.tipo === 'dose');
    expect(dosi).toHaveLength(30);
    expect(new Set(dosi.map((a) => oraDi(a.quando)))).toEqual(new Set(['08:00']));
  });
  it('tutti gli orari sono minuti interi, come chiede il server', () => {
    expect(programmati(dati([sera]), adesso + 12_345, []).every((a) => a.quando % 60_000 === 0)).toBe(true);
  });
});

describe('rinnovo', () => {
  const rinnovi = (d: Dati) => programmati(d, adesso, []).filter((a) => a.tipo === 'rinnovo').map((a) => `${dataDi(a.quando)} ${oraDi(a.quando)}`);
  it('avvisa quando restano 7 giorni, solo se la terapia prosegue', () => {
    expect(rinnovi(dati([terapia({ tipo: 'giornaliera', orari: ['20:00'] })]))).toEqual(['2027-01-17 09:00']);
    expect(rinnovi(dati([sera]))).toEqual([]);
    expect(rinnovi(dati([]))).toEqual([]);
  });
});

describe('scorte e scadenze', () => {
  it('avvisa a 30 e a 7 giorni dalla scadenza', () => {
    expect(vedi(dati([], [], [confezione('c', '2027-01-31', 1000)]))).toEqual(['riepilogo 01-01 09:00', 'riepilogo 01-24 09:00']);
  });
  it('ciò che è già dovuto va alle prossime 9:00, una volta sola', () => {
    const d = dati([], [], [confezione('c', '2027-01-02', 1000)]);
    expect(vedi(d)).toEqual(['riepilogo 12-26 09:00']);
    expect(vedi(d, alle('07:00'))).toEqual(['riepilogo 12-25 09:00', 'riepilogo 12-26 09:00']);
    expect(vedi(d, adesso, ['scadenza|c|30'])).toEqual(['riepilogo 12-26 09:00']);
    expect(vedi(d, alle('12:00', '2026-12-26'), ['scadenza|c|30', 'scadenza|c|7'])).toEqual([]);
  });
  it('più cose nello stesso giorno fanno un solo avviso', () => {
    expect(vedi(dati([], [], [confezione('c', '2027-01-31', 1000), confezione('e', '2027-01-31', 1000)]))).toHaveLength(2);
  });
  it('ignora confezioni scadute, vuote e rimosse', () => {
    expect(vedi(dati([], [], [confezione('a', '2026-12-24', 1000), confezione('b', '2027-01-31', 0), confezione('d', '2027-01-31', 1000, { rimossa: true })]))).toEqual([]);
  });
  it('avvisa il giorno in cui restano 7 giorni di terapia', () => {
    const t = terapia({ tipo: 'giornaliera', orari: ['20:00'] });
    // 10 dosi: dal 25/12 al 3/1. Il primo giorno scoperto è il 4/1.
    expect(vedi(dati([t], [], [confezione('c', '2028-12-31', 10_000)])).filter((a) => a.startsWith('riepilogo'))).toEqual(['riepilogo 12-28 09:00']);
    expect(vedi(dati([t], [], [confezione('c', '2028-12-31', 1000)]), adesso, ['scorta|m']).filter((a) => a.startsWith('riepilogo'))).toEqual([]);
  });
  it('al bisogno avvisa alla soglia', () => {
    const d = dati([terapia({ tipo: 'bisogno' })], [], [confezione('c', '2028-12-31', 2000)], { soglia: 2000 });
    expect(vedi(d)).toEqual(['riepilogo 12-26 09:00']);
  });
});

describe('testo alla ricezione', () => {
  const riga = (altro: Partial<Promemoria> = {}): Promemoria => ({
    id: 'x', tipo: 'dose', quando: alle('20:00'), terapia: 't', dose: id, previsto: alle('20:00'), inviato: true, ricevuto: null, ...altro,
  });
  const arrivo = alle('20:00') + 28_000;
  it('dice chi, quando, cosa e quanto', () => {
    expect(componi(riga(), dati([sera]), arrivo, [])).toMatchObject({ titolo: 'Persona A · 20:00', corpo: 'Medicinale X, 1 compressa' });
  });
  it('il secondo avviso sostituisce il primo e conserva l’orario della dose', () => {
    const secondo = componi(riga({ tipo: 'secondo', quando: alle('20:30') }), dati([sera]), alle('20:30'), []);
    expect(secondo).toMatchObject({ titolo: 'Persona A · 20:00', corpo: 'Non ancora segnata: Medicinale X, 1 compressa' });
    expect(secondo.tag).toBe(componi(riga(), dati([sera]), arrivo, []).tag);
  });
  it('se arriva il giorno dopo riporta anche la data', () => {
    expect(componi(riga(), dati([sera]), alle('07:00', '2026-12-26'), []).titolo).toBe('Persona A · 25/12 20:00');
  });
  it('non dice di prendere una dose già segnata', () => {
    const presa = dose({ id, previsto: alle('20:00'), stato: 'presa', effettivo: adesso, segnata: adesso });
    expect(componi(riga(), dati([sera], [presa]), arrivo, []).corpo).toBe('Medicinale X: già registrata.');
  });
  it('riconosce un avviso superato da un rinvio, dalla chiusura o dall’eliminazione', () => {
    const rimandata = dose({ id, previsto: alle('20:00'), rimandata: alle('21:00') });
    for (const d of [dati([sera], [rimandata]), dati([{ ...sera, a: alle('15:00') }]), dati([])]) {
      expect(componi(riga(), d, arrivo, []).corpo).toContain('non è più valido');
      expect(ancoraValido(riga(), d)).toBe(false);
    }
    expect(ancoraValido(riga({ quando: alle('21:30'), tipo: 'secondo' }), dati([sera], [rimandata]))).toBe(true);
  });
  it('riepiloga solo le novità e restituisce cosa ha mostrato', () => {
    const d = dati([], [], [confezione('c', '2027-01-02', 1000)]);
    const r = riga({ tipo: 'riepilogo', terapia: null, dose: null, previsto: null, quando: alle('09:00', '2026-12-26') });
    const esito = componi(r, d, alle('09:00', '2026-12-26') + 28_000, ['scadenza|c|30']);
    expect(esito.corpo).toBe('Medicinale X: scade il 02/01/2027');
    expect(esito.mostrate).toEqual(['scadenza|c|7']);
    expect(componi(r, d, alle('09:00', '2026-12-26') + 28_000, ['scadenza|c|30', 'scadenza|c|7']).corpo).toContain('Niente di nuovo');
  });
  it('il rinnovo dice quando finiscono i promemoria', () => {
    const r = riga({ tipo: 'rinnovo', terapia: null, dose: null, previsto: null, quando: alle('09:00', '2027-01-17') });
    expect(componi(r, dati([]), r.quando, []).corpo).toContain('24/01/2027');
  });
});
