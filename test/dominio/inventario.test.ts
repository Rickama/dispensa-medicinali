import { describe, expect, it } from 'vitest';
import { filtra, type Filtro, stessoLotto } from '../../src/dominio/inventario';
import type { Medicinale } from '../../src/dominio/tipi';
import { confezione } from './esempi';

const m = (id: string, nome: string, altro: Partial<Medicinale> = {}): Medicinale => ({
  id, nome, principio: '', scopo: '', categoria: 'farmaco', note: '', forma: '', unita: 'compresse', contaScorta: true, aic: '', soglia: null, archiviato: false, ...altro,
});
const medicinali = [m('a', 'Caffè X', { principio: 'Sostanza Uno' }), m('b', 'Beta', { categoria: 'integratore' }), m('c', 'Gamma', { categoria: 'veterinario' })];
const confezioni = [
  confezione('1', '2026-12-24', 1000, { medicinale: 'a' }), confezione('2', '2027-01-24', null, { medicinale: 'b' }), confezione('3', '2027-01-25', 1000, { medicinale: 'c' }),
  confezione('4', '2026-12-24', 0, { medicinale: 'c' }), confezione('5', '2026-12-30', 1000, { medicinale: 'c', rimossa: true }),
];
const cerca = (filtro: Partial<Filtro>) => filtra(medicinali, confezioni, { testo: '', categoria: '', stato: '', ...filtro }, '2026-12-25').map((x) => x.id);

describe('filtri dell’inventario', () => {
  it('senza filtri mostra tutto', () => expect(cerca({})).toEqual(['a', 'b', 'c']));
  it('cerca in nome e principio attivo, senza badare a maiuscole, accenti e spazi', () => {
    expect(cerca({ testo: ' CAFFE ' })).toEqual(['a']);
    expect(cerca({ testo: 'uno' })).toEqual(['a']);
    expect(cerca({ testo: 'niente' })).toEqual([]);
  });
  it('filtra per categoria', () => expect(cerca({ categoria: 'integratore' })).toEqual(['b']));
  it('distingue scaduti e in scadenza, ignorando confezioni vuote o rimosse', () => {
    expect(cerca({ stato: 'scaduti' })).toEqual(['a']);
    expect(cerca({ stato: 'inScadenza' })).toEqual(['b']);
  });
  it('combina i filtri', () => expect(cerca({ stato: 'scaduti', categoria: 'integratore' })).toEqual([]));
});

describe('confezione già presente', () => {
  const lotti = [
    confezione('1', '2028-03-31', 1000, { medicinale: 'a', lotto: 'ab12' }), confezione('2', '2028-03-31', 1000, { medicinale: 'b', lotto: 'ZZ' }),
    confezione('3', '2028-03-31', 1000, { medicinale: 'c', lotto: 'AB12', rimossa: true }), confezione('4', '2029-03-31', 1000, { medicinale: 'c', lotto: 'AB12' }),
  ];
  const presenti = (scadenza: string, lotto: string) => stessoLotto(lotti, { scadenza, lotto, aic: '' }).map((c) => c.id);
  it('confronta lotto e mese di scadenza, senza badare a maiuscole e spazi', () => {
    expect(presenti('2028-03-31', ' AB12 ')).toEqual(['1']);
    // A mano si può scrivere solo il mese: il giorno può differire.
    expect(presenti('2028-03-15', 'AB12')).toEqual(['1']);
  });
  it('senza lotto o senza scadenza non riconosce nulla', () => {
    expect(presenti('2028-03-31', '')).toEqual([]);
    expect(presenti('', 'AB12')).toEqual([]);
  });
});
