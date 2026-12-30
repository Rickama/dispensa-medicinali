import { describe, expect, it } from 'vitest';
import { leggiDate, nomiSimili, valutaDate } from '../../src/dominio/scritte';

const OGGI = '2026-12-30';

describe('date lette da una foto', () => {
  it.each([
    ['SCAD. 03/2028', ['2028-03']],
    ['Scad.03/28', ['2028-03']],
    ['EXP 31/03/2028', ['2028-03-31']],
    ['31.03.28', ['2028-03-31']],
    ['Scade il MAR 2028', ['2028-03']],
    ['marzo 2028', ['2028-03']],
    ['EXP 15 AUG 2029', ['2029-08-15']],
    ['GIU.29', ['2029-06']],
    ['SCAD 09 2027', ['2027-09']],
    ['2028-02-29', ['2028-02-29']],
    ['2028-11', ['2028-11']],
    // Lettere scambiate per cifre.
    ['SCAD O3/2O28', ['2028-03']],
    ['l1/2027', ['2027-11']],
    ['Prod. 03/2025 Scad. 03/2028', ['2025-03', '2028-03']],
  ])('%s', (testo, date) => expect(leggiDate(testo).sort()).toEqual(date));

  it.each(['13/2028', '00/2028', '31/02/2028', '29/02/2027', '03/1998', '123/2028', '03/20281', 'Lotto 7K091', 'OI/OL', 'martedì', '1/2/3/28', ''])(
    'nessuna data da "%s"', (testo) => expect(leggiDate(testo)).toEqual([]));

  it('compila da sola solo una data letta due volte, senza altre in dubbio', () => {
    expect(valutaDate(['SCAD 03/2028', '03/2028', 'x'], OGGI)).toEqual({ certa: '2028-03', possibili: ['2028-03'] });
    expect(valutaDate(['SCAD 03/2028', 'x'], OGGI)).toEqual({ certa: '', possibili: ['2028-03'] });
    expect(valutaDate(['03/2028', '03/2028', '08/2028'], OGGI)).toEqual({ certa: '', possibili: ['2028-03', '2028-08'] });
    expect(valutaDate(['x'], OGGI)).toEqual({ certa: '', possibili: [] });
  });

  it('una data passata o troppo lontana resta da scegliere', () => {
    for (const d of ['11/2026', '29/12/2026', '01/2033', '31/12/2032']) expect(valutaDate([d, d], OGGI).certa, d).toBe('');
    // Il mese in corso vale fino alla fine.
    expect(valutaDate(['12/2026', '12/2026'], OGGI).certa).toBe('2026-12');
    expect(valutaDate(['30/12/2026', '30/12/2026'], OGGI).certa).toBe('2026-12-30');
  });
});

describe('nomi simili al testo letto', () => {
  const NOMI = ['PRIMOLINA', 'PRIMOLINA FLU', 'SECONDOLO', 'SECONDOLO ALFA', 'SECONDOLO BETA', 'TERZOLO', 'PRIMULA'];

  it('mette per primo il nome che corrisponde meglio', () => {
    expect(nomiSimili(NOMI, 'Primolina 500 mg compresse')[0]).toBe('PRIMOLINA');
    expect(nomiSimili(NOMI, 'PRIMOLINA\nFLU')[0]).toBe('PRIMOLINA FLU');
    expect(nomiSimili(NOMI, 'secondolo beta 10 mg')[0]).toBe('SECONDOLO BETA');
  });

  it('sopporta una lettera sbagliata, non una parola diversa', () => {
    expect(nomiSimili(NOMI, 'PRlMOLINA')[0]).toBe('PRIMOLINA');
    expect(nomiSimili(NOMI, 'Quartolina 30 compresse')).toEqual([]);
    expect(nomiSimili(NOMI, 'i e o — 12')).toEqual([]);
  });

  it('un nome corto completo vale più di uno lungo riconosciuto a metà', () => {
    expect(nomiSimili(['SOLUZIONE PRIMARIA', 'ABC'], 'ABC 80 mg granulato per soluzione orale')[0]).toBe('ABC');
  });

  it('ne propone al massimo cinque', () => {
    expect(nomiSimili(Array.from({ length: 9 }, (_, i) => `PRIMOLINA ${'ABCDEFGHI'[i]}XY`), 'primolina')).toHaveLength(5);
  });
});
