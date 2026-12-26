import { describe, expect, it } from 'vitest';
import { aicValido, leggiBollino, leggiGs1 } from '../../src/dominio/codici';

const GS = '\u001d';
const vuoto = { scadenza: '', lotto: '', aic: '' };

describe('Data Matrix GS1', () => {
  it('ricava scadenza, lotto e AIC e ignora prodotto e numero di serie', () => {
    expect(leggiGs1(`010801234567890117280331` + `10AB12${GS}21XYZ9${GS}716012345676`)).toEqual({ scadenza: '2028-03-31', lotto: 'AB12', aic: '012345676' });
  });
  it('accetta i campi in qualunque ordine', () => {
    expect(leggiGs1(`716012345676${GS}21XYZ9${GS}17280331` + `0108012345678901` + `10AB12`)).toEqual({ scadenza: '2028-03-31', lotto: 'AB12', aic: '012345676' });
    // Separatore superfluo dopo un campo a lunghezza fissa, e uno in testa.
    expect(leggiGs1(`${GS}0108012345678901${GS}17280331${GS}10AB12${GS}`)).toEqual({ ...vuoto, scadenza: '2028-03-31', lotto: 'AB12' });
  });
  it('il lotto può contenere cifre che sembrano altri campi', () => {
    expect(leggiGs1(`1017280331${GS}17290131`)).toEqual({ ...vuoto, scadenza: '2029-01-31', lotto: '17280331' });
  });
  it('il giorno 00 vale la fine del mese, anche a febbraio', () => {
    expect(leggiGs1('17280200')?.scadenza).toBe('2028-02-29');
    expect(leggiGs1('17270200')?.scadenza).toBe('2027-02-28');
  });
  it('senza AIC restano scadenza e lotto', () => {
    expect(leggiGs1('1728033110AB12')).toEqual({ ...vuoto, scadenza: '2028-03-31', lotto: 'AB12' });
  });
  it('salta i campi interni dei produttori', () => {
    expect(leggiGs1(`91ABC${GS}17280331`)).toEqual({ ...vuoto, scadenza: '2028-03-31' });
  });
  it('scarta tutto se la struttura non torna', () => {
    const errati = ['', '172803', '17281331', '17280231', '17280a31', '0112345', '17280331' + '17290331', '99', 'https://example.com', '1728033110', `17280331${'10' + 'A'.repeat(21)}`, '1728033155'];
    for (const testo of errati) expect(leggiGs1(testo), testo).toBeNull();
  });
  it('un AIC malformato invalida il codice', () => {
    expect(leggiGs1('1728033171612345')).toBeNull();
  });
  it('un codice senza nulla di utile non è una lettura', () => expect(leggiGs1('0108012345678901')).toBeNull());
});

describe('bollino', () => {
  it('ricava solo l’AIC', () => expect(leggiBollino('A012345676')).toEqual({ ...vuoto, aic: '012345676' }));
  it('rifiuta altro', () => {
    for (const testo of ['A01234567', 'B012345676', 'ABC123', '']) expect(leggiBollino(testo), testo).toBeNull();
  });
});

it('controlla l’ultima cifra dell’AIC', () => {
  expect(aicValido('012345676')).toBe(true);
  expect(aicValido('012345677')).toBe(false);
  expect(aicValido('021345676')).toBe(false);
});
