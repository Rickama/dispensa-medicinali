import { describe, expect, it } from 'vitest';
import { dosiDiOggi, orarioRinviato } from '../../src/dominio/oggi';
import { istante, oraDi } from '../../src/dominio/tempo';
import type { Dose, Terapia } from '../../src/dominio/tipi';
import { dose, terapia } from './esempi';

const t = terapia({ tipo: 'giornaliera', orari: ['08:00', '20:00'] });
const adesso = istante('2026-12-25', '12:00');
const vedi = (terapie: Terapia[], dosi: Dose[], quando = adesso) =>
  dosiDiOggi(terapie, dosi, quando).map((v) => `${v.prima ? 'prima ' : ''}${v.prevista.id.split('|')[1]} ${v.stato}`);
const ieriPresa = dose({ id: 't|2026-12-24T20:00', previsto: istante('2026-12-24', '20:00'), stato: 'presa', effettivo: adesso, segnata: adesso });

describe('dosi di oggi', () => {
  it('mostra oggi e ciò che ieri non è stato segnato', () => {
    const saltata = dose({ id: 't|2026-12-24T08:00', previsto: istante('2026-12-24', '08:00'), stato: 'saltata', segnata: istante('2026-12-24', '08:05') });
    expect(vedi([t], [saltata])).toEqual(['prima 2026-12-24T20:00 aperta', '2026-12-25T08:00 aperta', '2026-12-25T20:00 aperta']);
  });
  it('una dose di ieri segnata oggi resta visibile, così si può annullare', () => {
    expect(vedi([t], [ieriPresa])).toContain('prima 2026-12-24T20:00 presa');
    expect(vedi([t], [ieriPresa], istante('2026-12-26', '12:00')).join()).not.toContain('2026-12-24');
  });
  it('una dose rimandata e ancora aperta resta anche dopo giorni', () => {
    const rimandata = dose({ id: 't|2026-12-20T08:00', previsto: istante('2026-12-20', '08:00'), rimandata: istante('2026-12-20', '08:30') });
    expect(vedi([t], [rimandata])[0]).toBe('prima 2026-12-20T08:00 aperta');
    expect(vedi([t], []).join()).not.toContain('2026-12-20');
  });
  it('ordina per l’orario rimandato', () => {
    const rimandata = dose({ id: 't|2026-12-25T08:00', previsto: istante('2026-12-25', '08:00'), rimandata: istante('2026-12-25', '21:00') });
    const voci = dosiDiOggi([t], [ieriPresa, rimandata], adesso).filter((v) => !v.prima);
    expect(voci.map((v) => oraDi(v.orario))).toEqual(['20:00', '21:00']);
  });
  it('una dose presa in anticipo resta visibile se poi la terapia viene chiusa', () => {
    const presa = dose({ id: 't|2026-12-25T20:00', previsto: istante('2026-12-25', '20:00'), stato: 'presa', effettivo: adesso, segnata: adesso });
    expect(vedi([{ ...t, a: adesso }], [presa])).toContain('2026-12-25T20:00 presa');
  });
  it('la dose aperta contata dall’orario effettivo resta finché non viene segnata', () => {
    const ore = terapia({ tipo: 'ore', ore: 8, prima: istante('2026-12-20', '08:00'), conta: 'effettivo' });
    expect(vedi([ore], [])).toEqual(['prima 0 aperta']);
    expect(vedi([{ ...ore, a: istante('2026-12-23', '00:00') }], [])).toEqual([]);
  });
  it('le dosi al bisogno non stanno nell’elenco', () => {
    expect(vedi([terapia({ tipo: 'bisogno' })], [dose({ id: 'x', previsto: adesso, stato: 'presa', effettivo: adesso, segnata: adesso })])).toEqual([]);
  });
});

it('il rinvio parte dall’orario previsto, o da adesso se è passato', () => {
  const alle = (ora: string) => istante('2026-12-25', ora);
  expect(orarioRinviato(alle('14:00'), alle('12:00'))).toBe(alle('14:30'));
  expect(orarioRinviato(alle('08:00'), alle('12:00') + 20_000)).toBe(alle('12:31'));
});
