import { describe, expect, it } from 'vitest';
import { conUnita, leggiQuantita, scriviQuantita } from '../../src/dominio/quantita';
import { dataDi, fineMese, giorniTra, giornoSettimana, istante, oraDi, piuGiorni } from '../../src/dominio/tempo';

const utc = (testo: string) => Date.parse(testo);

describe('tempo', () => {
  it('converte data e ora italiane in inverno e in estate', () => {
    expect(istante('2026-12-25', '08:00')).toBe(utc('2026-12-25T07:00Z'));
    expect(istante('2027-07-01', '08:00')).toBe(utc('2027-07-01T06:00Z'));
  });
  it('porta alle 3:00 un orario che cade nell’ora saltata', () => {
    expect(istante('2027-03-28', '02:30')).toBe(utc('2027-03-28T01:00Z'));
    expect(istante('2027-03-28', '02:00')).toBe(utc('2027-03-28T01:00Z'));
    expect(istante('2027-03-28', '03:00')).toBe(utc('2027-03-28T01:00Z'));
    expect(istante('2027-03-28', '01:59')).toBe(utc('2027-03-28T00:59Z'));
  });
  it('usa la prima occorrenza nell’ora ripetuta', () => {
    expect(istante('2026-10-25', '02:30')).toBe(utc('2026-10-25T00:30Z'));
  });
  it('ricava data e ora italiane a cavallo della mezzanotte', () => {
    expect(dataDi(utc('2026-12-31T23:00Z'))).toBe('2027-01-01');
    expect(oraDi(utc('2026-12-31T23:05Z'))).toBe('00:05');
  });
  it('calcola giorni, settimane e fine mese', () => {
    expect(piuGiorni('2028-02-28', 1)).toBe('2028-02-29');
    expect(piuGiorni('2027-01-01', -1)).toBe('2026-12-31');
    expect(giorniTra('2026-12-25', '2027-01-01')).toBe(7);
    expect(giornoSettimana('2026-12-25')).toBe(5);
    expect(giornoSettimana('2026-12-27')).toBe(7);
    expect(fineMese('2028-02')).toBe('2028-02-29');
    expect(fineMese('2027-02')).toBe('2027-02-28');
  });
});

describe('quantità', () => {
  it.each([['0,5', 500], ['1.25', 1250], [' 2 ', 2000], ['0,001', 1], ['1,1', 1100]])('legge %s', (testo, atteso) => {
    expect(leggiQuantita(testo)).toBe(atteso);
  });
  it.each(['', '0', '-1', '1,2345', 'abc', '1,', '1 2', '1e3', '1.000,5', '9999999'])('rifiuta "%s"', (testo) => {
    expect(leggiQuantita(testo)).toBeNull();
  });
  it('usa il singolare solo per uno', () => {
    expect([conUnita(1000, 'compresse'), conUnita(500, 'compresse'), conUnita(1000, 'ml')]).toEqual(['1 compressa', '0,5 compresse', '1 ml']);
  });
  it('accetta lo zero solo dove richiesto', () => expect(leggiQuantita('0', true)).toBe(0));
  it.each([[500, '0,5'], [2000, '2'], [1250, '1,25'], [1, '0,001'], [0, '0']])('scrive %i', (n, atteso) => {
    expect(scriviQuantita(n)).toBe(atteso);
  });
});
