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

/** Data Matrix stampato a puntini staccati, un po' storto, come su molte scatole. */
export async function disegnaPuntini(testo: string, modulo: number): Promise<ImageData> {
  const { symbol } = await writeBarcode(testo, { format: 'DataMatrix', options: 'gs1' });
  const lato = Math.round(symbol.width * modulo * 2);
  const data = new Uint8ClampedArray(lato * lato * 4).fill(255);
  const [c, s] = [Math.cos(0.2), Math.sin(0.2)];
  for (let y = 0; y < lato; y++) for (let x = 0; x < lato; x++) {
    const [dx, dy] = [(x - lato / 2) / modulo, (y - lato / 2) / modulo];
    const [u, v] = [dx * c + dy * s + symbol.width / 2, dy * c - dx * s + symbol.height / 2];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const nero = i >= 0 && j >= 0 && i < symbol.width && j < symbol.height && symbol.data[j * symbol.width + i] === 0;
    if (nero && Math.hypot(u - i - 0.5, v - j - 0.5) < 0.38) data.fill(50, 4 * (y * lato + x), 4 * (y * lato + x) + 3);
  }
  return { data, width: lato, height: lato, colorSpace: 'srgb' } as ImageData;
}

/** Senza compressione, così non serve una libreria. */
export function comeFile({ data, width, height }: ImageData): Blob {
  const file = Buffer.alloc(54 + width * height * 4);
  file.write('BM');
  file.writeUInt32LE(file.length, 2);
  file.writeUInt32LE(54, 10);
  file.writeUInt32LE(40, 14);
  file.writeInt32LE(width, 18);
  file.writeInt32LE(-height, 22);
  file.writeUInt16LE(1, 26);
  file.writeUInt16LE(32, 28);
  file.set(data, 54);
  return new Blob([file], { type: 'image/bmp' });
}
