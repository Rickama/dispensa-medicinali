import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { cercaAic } from '../../src/dominio/aifa';
import { aicValido } from '../../src/dominio/codici';
import info from '../../src/scansione/aifa.json';

it('l’elenco distribuito con l’app è completo, ordinato e consultabile', () => {
  const byte = new Uint8Array(gunzipSync(readFileSync('src/scansione/aifa.bin')));
  const righe = new TextDecoder().decode(byte).split('\n');
  expect(righe).toHaveLength(info.confezioni);
  const codici = righe.map((r) => r.slice(0, 9));
  expect(codici.every((c, i) => i === 0 || codici[i - 1]! < c)).toBe(true);
  expect(codici.filter((c) => !aicValido(c)).length).toBeLessThan(10);
  const sbagliate = righe.filter((r, i) => i % 11 === 0 && cercaAic(byte, r.slice(0, 9))?.nome !== r.split('\t')[1]);
  expect(sbagliate).toEqual([]);
});
