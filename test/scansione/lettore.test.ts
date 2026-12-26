import { beforeAll, describe, expect, it } from 'vitest';
import { leggiImmagine, prepara } from '../../src/scansione/lettore';
import { DATA_MATRIX, disegna, lettoreWasm } from './immagini';

beforeAll(() => prepara(lettoreWasm()));

describe('lettura di immagini vere', () => {
  it('Data Matrix con tutti i dati', async () => {
    expect(await leggiImmagine(await disegna('DataMatrix', DATA_MATRIX, 'gs1'))).toEqual({ scadenza: '2028-03-31', lotto: 'AB12', aic: '012345676' });
  });
  it('bollino', async () => {
    expect(await leggiImmagine(await disegna('Code32', '01234567'))).toEqual({ scadenza: '', lotto: '', aic: '012345676' });
  });
  it('altri codici sono riconosciuti come inutili', async () => {
    expect(await leggiImmagine(await disegna('DataMatrix', 'https://example.com'))).toBe('inutile');
    expect(await leggiImmagine(await disegna('EAN13', '801234567890'))).toBe('inutile');
  });
});
