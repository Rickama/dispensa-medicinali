/** Fotocamera e immagini, in comune tra la scansione dei codici e la lettura delle scritte. */

/** Metri. Undefined: fuoco automatico. */
const DISTANZE = [undefined, undefined, 0.13, 0.17, 0.22, 0.3, 0.1];

/** Ciò che i tipi del browser non descrivono ancora. */
export interface Ottica {
  zoom?: { max: number };
  focusMode?: string[];
  focusDistance?: { min: number; max: number };
}

/**
 * Su alcuni Android il fuoco automatico non aggancia il codice: si mira al centro e, se serve, si impone la distanza.
 * Ogni richiesta sostituisce la precedente, quindi le contiene tutte.
 */
export function regola(traccia: MediaStreamTrack, distanza?: number): Promise<void> {
  const { zoom, focusMode } = (traccia.getCapabilities?.() ?? {}) as Ottica;
  const richieste: object[] = [];
  // Un ingrandimento leggero permette di stare più lontani: da vicino molte fotocamere non mettono a fuoco.
  if (zoom && zoom.max >= 2) richieste.push({ zoom: 2 });
  if (focusMode?.includes('manual')) {
    richieste.push({ pointsOfInterest: [{ x: 0.5, y: 0.5 }] }, distanza ? { focusMode: 'manual', focusDistance: distanza } : { focusMode: 'continuous' });
  }
  return richieste.length > 0 ? traccia.applyConstraints({ advanced: richieste as MediaTrackConstraintSet[] }).catch(() => undefined) : Promise.resolve();
}

export function distanze(traccia: MediaStreamTrack): (number | undefined)[] {
  const { focusMode, focusDistance: d } = (traccia.getCapabilities?.() ?? {}) as Ottica;
  return focusMode?.includes('manual') && d ? DISTANZE.filter((x) => !x || (!(x < d.min) && !(x > d.max))) : [undefined];
}

export const apriFotocamera = () => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });

export const attesa = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ritaglia(sorgente: CanvasImageSource, x: number, y: number, l: number, a: number, scala: number): ImageData {
  const tela = document.createElement('canvas');
  tela.width = Math.round(l * scala);
  tela.height = Math.round(a * scala);
  const disegno = tela.getContext('2d', { willReadFrequently: true })!;
  disegno.drawImage(sorgente, x, y, l, a, 0, 0, tela.width, tela.height);
  return disegno.getImageData(0, 0, tela.width, tela.height);
}

/** `cosa` è ciò che si può fotografare in alternativa: "il codice", "la scritta". */
export function motivo(errore: unknown, cosa: string): string {
  const nome = errore instanceof DOMException ? errore.name : '';
  if (nome === 'NotAllowedError') return `La fotocamera non è permessa. Puoi permetterla nelle impostazioni del telefono, oppure fotografare ${cosa}.`;
  if (nome === 'NotFoundError' || !navigator.mediaDevices) return `Fotocamera non trovata. Puoi fotografare ${cosa} o scrivere a mano.`;
  return `La fotocamera non parte. Puoi fotografare ${cosa} o scrivere a mano.`;
}
