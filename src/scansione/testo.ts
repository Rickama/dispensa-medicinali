/** Lettura delle scritte. Tutto avviene sul telefono: motore e lingua arrivano dall'app stessa, di base la libreria li scaricherebbe da un servizio esterno. */
import { createWorker, PSM } from 'tesseract.js';
import urlMotore from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import urlLavoro from 'tesseract.js/dist/worker.min.js?url';
import { scarica } from './file';
import { ritaglia } from './fotocamera';
import { ripulisci } from './immagine';

const LINGUA = '/lettura/ita.traineddata.gz';
/** La lettura rende meglio con lettere alte 50-100 punti: la foto si porta sempre a questa larghezza. */
const LARGHEZZA = 1080;
/** Combinazione scelta misurando scritte simulate: ogni passaggio legge qualcosa che gli altri perdono. */
const PASSAGGI = [
  { scala: 1, rilievo: false, modi: [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT] },
  { scala: 0.5, rilievo: false, modi: [PSM.SINGLE_BLOCK] },
  { scala: 1, rilievo: true, modi: [PSM.SINGLE_BLOCK] },
];

export interface Riquadro { x: number; y: number; l: number; a: number }
export interface LettoreTesto {
  /** Le letture della stessa immagine, una per passaggio. */
  leggi: (sorgente: CanvasImageSource, r: Riquadro) => Promise<string[]>;
  chiudi: () => void;
}

export async function preparaTesto(): Promise<LettoreTesto> {
  // Il service worker li serve da qui: poi la lettura funziona anche senza rete.
  await Promise.all([urlMotore, urlLavoro, LINGUA].map(scarica));
  const lavoro = await createWorker('ita', undefined, {
    workerPath: urlLavoro, workerBlobURL: false, corePath: urlMotore, langPath: LINGUA.slice(0, LINGUA.lastIndexOf('/')), cacheMethod: 'none',
    errorHandler: () => undefined,
  });
  return {
    chiudi: () => void lavoro.terminate(),
    async leggi(sorgente, { x, y, l, a }) {
      const letture: string[] = [];
      // Si congela subito: tra un passaggio e l'altro il video va avanti.
      const intera = ritaglia(sorgente, x, y, l, a, LARGHEZZA / l);
      const tela = document.createElement('canvas');
      [tela.width, tela.height] = [intera.width, intera.height];
      tela.getContext('2d')!.putImageData(intera, 0, 0);
      for (const { scala, rilievo, modi } of PASSAGGI) {
        const parte = ritaglia(tela, 0, 0, tela.width, tela.height, scala);
        const pulita = document.createElement('canvas');
        [pulita.width, pulita.height] = [parte.width, parte.height];
        pulita.getContext('2d')!.putImageData(new ImageData(ripulisci(parte, rilievo), parte.width, parte.height), 0, 0);
        for (const modo of modi) {
          await lavoro.setParameters({ tessedit_pageseg_mode: modo });
          letture.push((await lavoro.recognize(pulita)).data.text);
        }
      }
      return letture;
    },
  };
}
