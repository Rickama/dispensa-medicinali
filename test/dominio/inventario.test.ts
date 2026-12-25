import { describe, expect, it } from 'vitest';
import { filtra, type Filtro } from '../../src/dominio/inventario';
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
