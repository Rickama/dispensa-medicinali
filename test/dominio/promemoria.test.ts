import { describe, expect, it } from 'vitest';
import { controllaOrario, dataOra, GIORNO, MINUTO, oraPrecisa, ritardo, traMinuti } from '../../src/dominio/promemoria';

const ADESSO = Date.UTC(2026, 11, 24, 10, 0, 30);

describe('traMinuti', () => {
  it('arrotonda al minuto intero successivo, mai prima del tempo richiesto', () => {
    expect(traMinuti(ADESSO, 2)).toBe(Date.UTC(2026, 11, 24, 10, 3));
  });
  it('non aggiunge un minuto se è già intero', () => {
    expect(traMinuti(Date.UTC(2026, 11, 24, 10, 0), 2)).toBe(Date.UTC(2026, 11, 24, 10, 2));
  });
});

describe('controllaOrario', () => {
  const base = Date.UTC(2026, 11, 24, 10, 1);
  it('accetta un minuto intero futuro', () => expect(controllaOrario(base, ADESSO)).toBe('valido'));
  it('rifiuta orari passati', () => expect(controllaOrario(base - MINUTO, ADESSO)).toBe('passato'));
  it('rifiuta oltre 30 giorni', () => {
    expect(controllaOrario(base + 30 * GIORNO - MINUTO, ADESSO)).toBe('valido');
    expect(controllaOrario(base + 30 * GIORNO, ADESSO)).toBe('troppo-lontano');
  });
  it.each([NaN, '1', null, undefined, base + 1, Infinity])('rifiuta %s', (v) => {
    expect(controllaOrario(v, ADESSO)).toBe('non-valido');
  });
});

describe('ora italiana', () => {
  it("rispetta ora solare e ora legale", () => {
    expect(dataOra(Date.UTC(2026, 11, 24, 7, 30))).toBe('24/12 08:30');
    expect(dataOra(Date.UTC(2026, 6, 1, 6, 30))).toBe('01/07 08:30');
  });
  it('passa da 01:59 a 03:00 il 28 marzo 2027', () => {
    expect(dataOra(Date.UTC(2027, 2, 28, 0, 59))).toBe('28/03 01:59');
    expect(dataOra(Date.UTC(2027, 2, 28, 1, 0))).toBe('28/03 03:00');
  });
  it('scrive la mezzanotte come 00', () => {
    expect(oraPrecisa(Date.UTC(2026, 11, 24, 23, 0, 5))).toBe('00:00:05');
  });
});

it('descrive il ritardo', () => {
  expect(ritardo(0, 4_000)).toBe('+4 s');
  expect(ritardo(0, 190_000)).toBe('+3 min 10 s');
  expect(ritardo(0, 2 * 3_600_000 + 5 * MINUTO)).toBe('+2 h 5 min');
  expect(ritardo(2_000, 0)).toBe('-2 s');
});
