import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { type DatiCodice, leggiBollino, leggiGs1 } from '../dominio/codici';

/** 'inutile': c'è un codice, ma non contiene dati del medicinale. Null: nessun codice. */
export type Lettura = DatiCodice | 'inutile' | null;

/** Il binario arriva dall'app stessa: di base la libreria lo scaricherebbe da un servizio esterno. */
export const prepara = (wasmBinary: ArrayBuffer): Promise<unknown> => prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });

export async function leggiImmagine(immagine: ImageData | Blob): Promise<Lettura> {
  // `tryDenoise` unisce i puntini staccati con cui sono stampati molti codici: senza, più la foto è nitida meno si legge.
  const trovati = await readBarcodes(immagine, { formats: ['DataMatrix', 'Code32', 'EAN13'], textMode: 'Plain', maxNumberOfSymbols: 4, tryDenoise: true });
  const validi = trovati.filter((c) => c.isValid);
  for (const c of validi) if (c.format === 'DataMatrix' && c.contentType === 'GS1') {
    const dati = leggiGs1(c.text);
    if (dati) return dati;
  }
  // Il Data Matrix ha la precedenza, perché contiene anche la scadenza.
  for (const c of validi) if (c.format === 'Code32') {
    const dati = leggiBollino(c.text);
    if (dati) return dati;
  }
  return validi.length > 0 ? 'inutile' : null;
}
