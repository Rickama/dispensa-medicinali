import { describe, expect, it } from 'vitest';
import { scala, scortaFinisce, scortaValida, statoScadenza } from '../../src/dominio/scorte';
import { istante } from '../../src/dominio/tempo';
import { confezione as c, dose, terapia } from './esempi';

const oggi = '2026-12-25';
const adesso = istante(oggi, '12:00');

describe('scadenze', () => {
  it.each([
    ['2026-12-24', 'scaduta'], ['2026-12-25', 'entro7'], ['2027-01-01', 'entro7'], ['2027-01-02', 'entro30'],
    ['2027-01-24', 'entro30'], ['2027-01-25', 'valida'],
  ])('%s è %s', (data, atteso) => expect(statoScadenza(data, oggi)).toBe(atteso));
});

describe('scalo', () => {
  it('parte dalla confezione valida che scade prima e prosegue con la successiva', () => {
    const esito = scala([c('tardi', '2028-01-31', 5000), c('presto', '2027-01-31', 500)], 1500, oggi);
    expect(esito).toEqual({ scarichi: [{ confezione: 'presto', quantita: 500 }, { confezione: 'tardi', quantita: 1000 }], mancante: 0 });
  });
  it('non usa mai confezioni scadute, rimosse, vuote o senza conteggio', () => {
    const confezioni = [c('scaduta', '2026-12-24', 9000), c('rimossa', '2027-12-31', 9000, { rimossa: true }), c('vuota', '2027-12-31', 0), c('x', '2027-12-31', null)];
    expect(scala(confezioni, 1000, oggi)).toEqual({ scarichi: [], mancante: 1000 });
    expect(scortaValida(confezioni, oggi)).toBe(0);
  });
  it('scala ciò che c’è e dice quanto manca', () => {
    expect(scala([c('a', '2026-12-25', 300)], 1000, oggi)).toEqual({ scarichi: [{ confezione: 'a', quantita: 300 }], mancante: 700 });
  });
});

describe('scorta per 7 giorni', () => {
  const t = terapia({ tipo: 'giornaliera', orari: ['08:00', '20:00'] });
  it('basta se copre tutte le dosi', () => expect(scortaFinisce([c('a', '2028-01-31', 14000)], [t], [], adesso)).toBeNull());
  it('indica il primo giorno scoperto', () => {
    expect(scortaFinisce([c('a', '2028-01-31', 3000)], [t], [], adesso)).toBe('2026-12-27');
  });
  it('non conta su una confezione che scade nel frattempo', () => {
    expect(scortaFinisce([c('a', '2026-12-27', 90000)], [t], [], adesso)).toBe('2026-12-28');
  });
  it('somma tutte le terapie e non conta le dosi già segnate', () => {
    const altra = terapia({ tipo: 'giornaliera', orari: ['20:00'] }, { id: 'u', dose: 2000 });
    expect(scortaFinisce([c('a', '2028-01-31', 2000)], [t, altra], [], adesso)).toBe('2026-12-25');
    const presa = dose({ id: 't|2026-12-25T20:00', previsto: istante(oggi, '20:00'), stato: 'presa', effettivo: adesso });
    expect(scortaFinisce([c('a', '2028-01-31', 2000)], [t, altra], [presa], adesso)).toBe('2026-12-26');
  });
  it('proietta anche "ogni X ore" dall’orario effettivo', () => {
    const ore = terapia({ tipo: 'ore', ore: 12, prima: istante(oggi, '20:00'), conta: 'effettivo' });
    expect(scortaFinisce([c('a', '2028-01-31', 2000)], [ore], [], adesso)).toBe('2026-12-26');
  });
  it('conta le dosi rimandate', () => {
    const rimandata = dose({ id: 't|2026-12-25T08:00', previsto: istante(oggi, '08:00'), rimandata: istante(oggi, '13:00') });
    expect(scortaFinisce([c('a', '2028-01-31', 1000)], [t], [rimandata], adesso)).toBe('2026-12-25');
  });
});
