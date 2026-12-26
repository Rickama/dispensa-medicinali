/** Immagini di codici con dati inventati, per provare la lettura vera. */
import { readFileSync } from 'node:fs';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

const binario = (percorso: string) => new Uint8Array(readFileSync(`node_modules/zxing-wasm/dist/${percorso}`)).buffer;
export const lettoreWasm = () => binario('reader/zxing_reader.wasm');

prepareZXingModule({ overrides: { wasmBinary: binario('writer/zxing_writer.wasm') } });

export async function disegna(format: 'DataMatrix' | 'Code32' | 'EAN13', testo: string, options = '') {
  const esito = await writeBarcode(testo, { format, options, scale: 6 });
  if (!esito.image) throw new Error(esito.error);
  return esito.image;
}
export const DATA_MATRIX = '(01)08012345678901(17)280331(10)AB12(21)XYZ9(716)012345676';
