import { describe, expect, it } from 'vitest';
import { dataDi, istante, oraDi } from '../../src/dominio/tempo';
import { chiudi, doseAperta, dosiPreviste, prossimeDosi, versioniAttuali } from '../../src/dominio/terapie';
import type { Terapia } from '../../src/dominio/tipi';
import { dose, terapia } from './esempi';

const ORA = 3_600_000;
const elenco = (t: Terapia, da: string, a: string) =>
  dosiPreviste(t, [], istante(da, '00:00'), istante(a, '00:00')).map((p) => `${dataDi(p.previsto)} ${oraDi(p.previsto)}`);

describe('orari fissi', () => {
  it('ogni giorno, in ordine, anche se gli orari sono inseriti alla rinfusa', () => {
    expect(elenco(terapia({ tipo: 'giornaliera', orari: ['20:00', '08:00'] }), '2026-12-25', '2026-12-27')).toEqual([
      '2026-12-25 08:00', '2026-12-25 20:00', '2026-12-26 08:00', '2026-12-26 20:00',
    ]);
  });
  it('a mezzanotte appartiene al giorno che inizia', () => {
    expect(elenco(terapia({ tipo: 'giornaliera', orari: ['00:00'] }), '2026-12-25', '2026-12-26')).toEqual(['2026-12-25 00:00']);
  });
  it('segue l’orologio attraverso i cambi dell’ora, una volta al giorno', () => {
    const t = terapia({ tipo: 'giornaliera', orari: ['02:30'] }, { da: istante('2026-10-01', '00:00') });
    expect(elenco(t, '2026-10-24', '2026-10-27')).toEqual(['2026-10-24 02:30', '2026-10-25 02:30', '2026-10-26 02:30']);
    expect(elenco(t, '2027-03-27', '2027-03-30')).toEqual(['2027-03-27 02:30', '2027-03-28 03:00', '2027-03-29 02:30']);
  });
  it('nei giorni della settimana scelti', () => {
    expect(elenco(terapia({ tipo: 'settimana', giorni: [1, 5], orari: ['09:00'] }), '2026-12-21', '2026-12-29')).toEqual([
      '2026-12-21 09:00', '2026-12-25 09:00', '2026-12-28 09:00',
    ]);
  });
  it('a giorni alterni, anche a cavallo dell’anno e del cambio dell’ora', () => {
    const t = terapia({ tipo: 'alterni', dal: '2026-12-29', orari: ['09:00'] });
    expect(elenco(t, '2026-12-25', '2027-01-04')).toEqual(['2026-12-29 09:00', '2026-12-31 09:00', '2027-01-02 09:00']);
    expect(elenco(t, '2027-03-27', '2027-04-01')).toEqual(['2027-03-27 09:00', '2027-03-29 09:00', '2027-03-31 09:00']);
  });
  it('una volta al mese, spostata all’ultimo giorno nei mesi corti', () => {
    const t = terapia({ tipo: 'mese', giorno: 31, orari: ['09:00'] });
    expect(elenco(t, '2027-01-01', '2027-06-01')).toEqual([
      '2027-01-31 09:00', '2027-02-28 09:00', '2027-03-31 09:00', '2027-04-30 09:00', '2027-05-31 09:00',
    ]);
    expect(elenco(t, '2028-02-01', '2028-03-01')).toEqual(['2028-02-29 09:00']);
  });
  it('rispetta inizio e fine della terapia, con la fine esclusa', () => {
    const t = terapia({ tipo: 'giornaliera', orari: ['08:00', '20:00'] }, { da: istante('2026-12-25', '10:00'), a: istante('2026-12-26', '20:00') });
    expect(elenco(t, '2026-12-24', '2026-12-30')).toEqual(['2026-12-25 20:00', '2026-12-26 08:00']);
  });
  it('dà identificativi stabili e diversi anche quando due orari coincidono', () => {
    const t = terapia({ tipo: 'giornaliera', orari: ['02:30', '03:00'] });
    const ids = dosiPreviste(t, [], istante('2027-03-28', '00:00'), istante('2027-03-29', '00:00')).map((p) => p.id);
    expect(ids).toEqual(['t|2027-03-28T02:30', 't|2027-03-28T03:00']);
  });
  it('al bisogno non prevede dosi', () => expect(elenco(terapia({ tipo: 'bisogno' }), '2026-12-25', '2027-01-25')).toEqual([]));
});

describe('ogni X ore', () => {
  it('conta le ore reali nei due cambi dell’ora', () => {
    const autunno = terapia({ tipo: 'ore', ore: 8, prima: istante('2026-10-24', '22:00'), conta: 'previsto' }, { da: istante('2026-10-24', '00:00') });
    expect(elenco(autunno, '2026-10-24', '2026-10-26')).toEqual(['2026-10-24 22:00', '2026-10-25 05:00', '2026-10-25 13:00', '2026-10-25 21:00']);
    const primavera = terapia({ tipo: 'ore', ore: 8, prima: istante('2027-03-27', '22:00'), conta: 'previsto' });
    expect(elenco(primavera, '2027-03-27', '2027-03-28')).toEqual(['2027-03-27 22:00']);
    expect(elenco(primavera, '2027-03-28', '2027-03-29')).toEqual(['2027-03-28 07:00', '2027-03-28 15:00', '2027-03-28 23:00']);
  });
  it('dall’orario previsto non risente dei ritardi e mantiene i numeri', () => {
    const prima = istante('2026-12-25', '08:00');
    const t = terapia({ tipo: 'ore', ore: 6, prima, conta: 'previsto' });
    const presa = dose({ id: 't|0', numero: 0, previsto: prima, effettivo: prima + ORA, stato: 'presa' });
    expect(dosiPreviste(t, [presa], prima + 6 * ORA, prima + 13 * ORA)).toEqual([
      { id: 't|1', numero: 1, previsto: prima + 6 * ORA }, { id: 't|2', numero: 2, previsto: prima + 12 * ORA },
    ]);
  });
  describe('dall’orario effettivo', () => {
    const prima = istante('2026-12-25', '08:00');
    const t = terapia({ tipo: 'ore', ore: 8, prima, conta: 'effettivo' });
    it('parte dalla prima dose scelta', () => expect(doseAperta(t, [])).toEqual({ id: 't|0', numero: 0, previsto: prima }));
    it('conta da quando la dose è stata presa', () => {
      const presa = dose({ id: 't|0', numero: 0, previsto: prima, effettivo: prima + 2 * ORA, stato: 'presa' });
      expect(doseAperta(t, [presa])).toEqual({ id: 't|1', numero: 1, previsto: prima + 10 * ORA });
      expect(dosiPreviste(t, [presa], prima, prima + 100 * ORA)).toHaveLength(1);
    });
    it('se saltata conta dall’orario previsto', () => {
      const saltata = dose({ id: 't|0', numero: 0, previsto: prima, stato: 'saltata' });
      expect(doseAperta(t, [saltata])?.previsto).toBe(prima + 8 * ORA);
    });
    it('una dose rimandata resta quella aperta', () => {
      const rimandata = dose({ id: 't|0', numero: 0, previsto: prima, rimandata: prima + ORA });
      expect(doseAperta(t, [rimandata])).toEqual({ id: 't|0', numero: 0, previsto: prima });
    });
    it('non apre dosi oltre la fine', () => {
      const presa = dose({ id: 't|0', numero: 0, previsto: prima, effettivo: prima, stato: 'presa' });
      expect(doseAperta({ ...t, a: prima + 8 * ORA }, [presa])).toBeNull();
    });
  });
});

describe('anteprima', () => {
  it('mostra le prossime dosi, anche mensili', () => {
    const t = terapia({ tipo: 'mese', giorno: 30, orari: ['09:00'] });
    expect(prossimeDosi(t, istante('2027-01-30', '10:00'), 3).map(dataDi)).toEqual(['2027-02-28', '2027-03-30', '2027-04-30']);
  });
  it('per l’orario effettivo suppone dosi puntuali', () => {
    const prima = istante('2026-12-25', '08:00');
    expect(prossimeDosi(terapia({ tipo: 'ore', ore: 8, prima, conta: 'effettivo' }), prima - ORA, 3)).toEqual([prima, prima + 8 * ORA, prima + 16 * ORA]);
  });
});

describe('versioni', () => {
  const alle = (data: string) => istante(data, '00:00');
  const f = { tipo: 'bisogno' } as const;
  it('chiude senza allungare e senza andare prima dell’inizio', () => {
    expect(chiudi(terapia(f, { da: 10, a: null }), 20).a).toBe(20);
    expect(chiudi(terapia(f, { da: 10, a: 15 }), 20).a).toBe(15);
    expect(chiudi(terapia(f, { da: 30, a: null }), 20).a).toBe(30);
  });
  it('elenca quella in corso e quella futura, non le sostituite né le vuote', () => {
    const v = (id: string, da: string, a: string | null) => terapia(f, { id, da: alle(da), a: a === null ? null : alle(a) });
    const versioni = [v('sostituita', '2026-12-01', '2026-12-10'), v('attuale', '2026-12-10', '2026-12-30'), v('vuota', '2026-12-28', '2026-12-28'), v('futura', '2026-12-30', null)];
    expect(versioniAttuali(versioni, alle('2026-12-25')).map((t) => t.id)).toEqual(['attuale', 'futura']);
    expect(versioniAttuali([v('a', '2026-12-01', '2026-12-10'), v('b', '2026-12-10', '2026-12-20')], alle('2026-12-25')).map((t) => t.id)).toEqual(['b']);
  });
});
