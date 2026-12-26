import { describe, expect, it } from 'vitest';
import { cercaAic, simili } from '../../src/dominio/aifa';
import type { Medicinale } from '../../src/dominio/tipi';

const righe = [
  '012345676\tMEDICINALE X\t10 MG COMPRESSE - 30 COMPRESSE\tCompressa\tPRINCIPIO À',
  '012345688\tMEDICINALE X\t20 MG COMPRESSE - 30 COMPRESSE\tCompressa\tPRINCIPIO À',
  '098765430\tMEDICINALE Y\tFLACONE 100 ML\tSciroppo\t',
];
const elenco = (r: string[]) => new TextEncoder().encode(r.join('\n'));

describe('ricerca nell’elenco AIFA', () => {
  it('trova ogni voce, dalla prima all’ultima', () => {
    expect(cercaAic(elenco(righe), '012345676')).toEqual({
      aic: '012345676', nome: 'MEDICINALE X', descrizione: '10 MG COMPRESSE - 30 COMPRESSE', forma: 'Compressa', principio: 'PRINCIPIO À',
    });
    expect(cercaAic(elenco(righe), '012345688')?.descrizione).toContain('20 MG');
    expect(cercaAic(elenco(righe), '098765430')).toMatchObject({ nome: 'MEDICINALE Y', principio: '' });
  });
  it('non confonde un codice assente con uno vicino', () => {
    for (const aic of ['000000000', '012345677', '999999999', '', '01234567']) expect(cercaAic(elenco(righe), aic), aic).toBeNull();
    expect(cercaAic(new Uint8Array(), '012345676')).toBeNull();
  });
  it('regge un elenco lungo', () => {
    const molte = Array.from({ length: 5000 }, (_, n) => `${String(n * 3).padStart(9, '0')}\tN${n}\t${'x'.repeat(n % 50)}\tF\tP`);
    const byte = elenco(molte);
    for (let n = 0; n < 5000; n += 7) expect(cercaAic(byte, String(n * 3).padStart(9, '0'))?.nome).toBe(`N${n}`);
    expect(cercaAic(byte, '000000001')).toBeNull();
  });
});

it('propone i medicinali con lo stesso primo nome, senza guardare maiuscole e accenti', () => {
  const m = (nome: string) => ({ nome }) as Medicinale;
  const tutti = [m('Medicinàle x 20 mg'), m('Altro'), m('Medicinalex')];
  expect(simili(tutti, 'MEDICINALE Y')).toEqual([tutti[0]]);
  expect(simili(tutti, '')).toEqual([]);
});
