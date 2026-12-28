import type { TargetedEvent } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { DatiCodice } from '../dominio/codici';
import { preparaElenco, preparaLettore } from './file';
import { leggiImmagine, type Lettura } from './lettore';

const PAUSA = 120;
/** Oltre questa misura la foto rallenta la lettura senza migliorarla. */
const LATO_FOTO = 2400;
/** Certi codici a puntini si leggono solo un po' rimpiccioliti: provarle entrambe rende più di ogni altra combinazione misurata. */
const SCALE = [1, 0.7];
const INUTILE = 'Questo codice non contiene dati del medicinale. Cerca quello quadrato o il bollino.';

/** Metri. Undefined: fuoco automatico. */
const DISTANZE = [undefined, undefined, 0.13, 0.17, 0.22, 0.3, 0.1];
/** Letture a vuoto prima di cambiare distanza: circa un secondo e mezzo. */
const GIRI = 8;

/** Ciò che i tipi del browser non descrivono ancora. */
interface Ottica {
  zoom?: { max: number };
  focusMode?: string[];
  focusDistance?: { min: number; max: number };
}

/**
 * Su alcuni Android il fuoco automatico non aggancia il codice: si mira al centro e, se serve, si impone la distanza.
 * Ogni richiesta sostituisce la precedente, quindi le contiene tutte.
 */
function regola(traccia: MediaStreamTrack, distanza?: number): Promise<void> {
  const { zoom, focusMode } = (traccia.getCapabilities?.() ?? {}) as Ottica;
  const richieste: object[] = [];
  // Un ingrandimento leggero permette di stare più lontani: da vicino molte fotocamere non mettono a fuoco.
  if (zoom && zoom.max >= 2) richieste.push({ zoom: 2 });
  if (focusMode?.includes('manual')) {
    richieste.push({ pointsOfInterest: [{ x: 0.5, y: 0.5 }] }, distanza ? { focusMode: 'manual', focusDistance: distanza } : { focusMode: 'continuous' });
  }
  return richieste.length > 0 ? traccia.applyConstraints({ advanced: richieste as MediaTrackConstraintSet[] }).catch(() => undefined) : Promise.resolve();
}

function distanze(traccia: MediaStreamTrack): (number | undefined)[] {
  const { focusMode, focusDistance: d } = (traccia.getCapabilities?.() ?? {}) as Ottica;
  return focusMode?.includes('manual') && d ? DISTANZE.filter((x) => !x || (!(x < d.min) && !(x > d.max))) : [undefined];
}

/** Per capire da uno screenshot perché una fotocamera non legge. */
function tecnici(traccia: MediaStreamTrack, foto: string): string {
  const { focusMode, focusDistance: d } = (traccia.getCapabilities?.() ?? {}) as Ottica;
  const ora = traccia.getSettings() as MediaTrackSettings & { zoom?: number; focusMode?: string; focusDistance?: number };
  return [traccia.label, `video ${ora.width}×${ora.height}`, `foto ${foto}`, `zoom ${ora.zoom ?? '-'}`, `fuoco ${ora.focusMode ?? '-'} ${ora.focusDistance ?? ''}`, `possibili ${focusMode?.join('/') ?? '-'} ${d ? `${d.min}-${d.max}` : ''}`].join(', ');
}

const attesa = (ms: number) => new Promise((r) => setTimeout(r, ms));

function ritaglia(sorgente: CanvasImageSource, x: number, y: number, l: number, a: number, scala: number): ImageData {
  const tela = document.createElement('canvas');
  tela.width = Math.round(l * scala);
  tela.height = Math.round(a * scala);
  const disegno = tela.getContext('2d', { willReadFrequently: true })!;
  disegno.drawImage(sorgente, x, y, l, a, 0, 0, tela.width, tela.height);
  return disegno.getImageData(0, 0, tela.width, tela.height);
}

function motivo(errore: unknown): string {
  const nome = errore instanceof DOMException ? errore.name : '';
  if (nome === 'NotAllowedError') return 'La fotocamera non è permessa. Puoi permetterla nelle impostazioni del telefono, oppure fotografare il codice.';
  if (nome === 'NotFoundError' || !navigator.mediaDevices) return 'Fotocamera non trovata. Puoi fotografare il codice o scrivere a mano.';
  return 'La fotocamera non parte. Puoi fotografare il codice o scrivere a mano.';
}

/**
 * Si apre sopra la schermata, senza cambiare indirizzo: su iPhone, nelle app aggiunte alla schermata Home,
 * a ogni cambio di indirizzo il permesso della fotocamera può essere richiesto di nuovo.
 */
export function Scansione({ letto, aMano, chiudi }: { letto: (dati: DatiCodice) => void; aMano: () => void; chiudi: () => void }) {
  const finestra = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const finito = useRef(false);
  const scattando = useRef(false);
  /** Presente dopo una foto non riuscita. */
  const [dettagli, setDettagli] = useState('');
  const [stato, setStato] = useState('Preparo la fotocamera…');
  const [pronto, setPronto] = useState(false);
  /** Undefined: in preparazione. Null: serve la fotocamera del telefono, e resta così perché il campo della foto non sparisca mentre è aperta. */
  const [scatto, setScatto] = useState<ImageCapture | null | undefined>();
  const [visibile, setVisibile] = useState(document.visibilityState === 'visible');

  const consegna = (dati: DatiCodice) => {
    if (finito.current) return;
    finito.current = true;
    letto(dati);
  };

  useLayoutEffect(() => finestra.current!.showModal(), []);
  useEffect(() => {
    const cambia = () => setVisibile(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', cambia);
    void preparaElenco().catch(() => undefined);
    preparaLettore().then(() => setPronto(true), (errore: unknown) => {
      setScatto(null);
      setStato(errore instanceof TypeError ? 'Per la prima scansione serve la rete. Ora puoi scrivere a mano.' : 'Il lettore dei codici non parte su questo telefono. Puoi scrivere a mano.');
    });
    return () => document.removeEventListener('visibilitychange', cambia);
  }, []);

  // La fotocamera resta accesa solo con la finestra aperta e in primo piano.
  useEffect(() => {
    if (!pronto || !visibile) return;
    let attiva = true;
    let flusso: MediaStream | undefined;
    const spegni = () => flusso?.getTracks().forEach((t) => t.stop());
    void (async () => {
      try {
        flusso = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (!attiva) return spegni();
        const traccia = flusso.getVideoTracks()[0]!;
        await regola(traccia);
        const v = video.current!;
        v.srcObject = flusso;
        await v.play();
        if (!attiva) return;
        setScatto((s) => (s === null || !('ImageCapture' in window) ? null : new ImageCapture(traccia)));
        setStato('Inquadra il codice quadrato o il bollino.');
        let precedente = '';
        const prove = distanze(traccia);
        for (let giro = 0; attiva; giro++) {
          await attesa(PAUSA);
          // Durante lo scatto, o se un codice si legge già, il fuoco resta com'è.
          if (prove.length > 1 && giro > 0 && giro % GIRI === 0 && !precedente && !scattando.current) await regola(traccia, prove[(giro / GIRI) % prove.length]);
          const lato = Math.min(v.videoWidth, v.videoHeight);
          if (!attiva || lato === 0) continue;
          const lettura = await leggiImmagine(ritaglia(v, (v.videoWidth - lato) / 2, (v.videoHeight - lato) / 2, lato, lato, SCALE[giro % SCALE.length]!));
          if (!attiva) return;
          // Una volta sola, per non coprire gli altri messaggi.
          if (lettura === 'inutile' && precedente !== 'inutile') setStato(INUTILE);
          // Servono due letture uguali: un'immagine mossa non deve bastare. Quelle a vuoto in mezzo non contano.
          const attuale = lettura === 'inutile' ? lettura : lettura ? JSON.stringify(lettura) : '';
          if (lettura && lettura !== 'inutile' && attuale === precedente) return consegna(lettura);
          if (attuale) precedente = attuale;
        }
      } catch (errore) {
        if (!attiva) return;
        setScatto(null);
        setStato(motivo(errore));
      }
    })();
    return () => {
      attiva = false;
      setScatto((s) => (s === null ? null : undefined));
      spegni();
    };
  }, [pronto, visibile]);

  const daFoto = async (file: Blob, da?: ImageCapture) => {
    setStato('Leggo la foto…');
    try {
      await preparaLettore();
      const foto = await createImageBitmap(file);
      const scala = Math.min(1, LATO_FOTO / Math.max(foto.width, foto.height));
      let lettura: Lettura = null;
      for (const s of SCALE) lettura ??= await leggiImmagine(ritaglia(foto, 0, 0, foto.width, foto.height, scala * s));
      const misure = `${foto.width}×${foto.height}`;
      foto.close();
      if (lettura && lettura !== 'inutile') return consegna(lettura);
      if (da) setDettagli(tecnici(da.track, misure));
      setStato(lettura === 'inutile' ? INUTILE : 'Nessun codice leggibile nella foto. Avvicinati, con più luce e senza riflessi.');
    } catch {
      setStato('Non riesco a leggere questa foto. Riprova o scrivi a mano.');
    }
  };

  /** Aprire la fotocamera del telefono può far chiudere l'app su Android ("Memoria insufficiente"): se possibile si scatta da qui. */
  const scatta = async (da: ImageCapture) => {
    setStato('Scatto la foto…');
    let foto: Blob;
    scattando.current = true;
    try {
      foto = await da.takePhoto();
    } catch {
      setScatto(null);
      return setStato('La foto non riesce. Tocca di nuovo per usare la fotocamera del telefono.');
    } finally {
      scattando.current = false;
    }
    await daFoto(foto, da);
  };

  const scelta = (e: TargetedEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (file) void daFoto(file);
  };

  return (
    <dialog ref={finestra} class="scansione" aria-label="Scansiona una confezione" onCancel={(e) => {
      // Arriva qui anche l'annullamento della foto, che non deve chiudere la finestra.
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      chiudi();
    }}>
      <div class="inquadratura"><video ref={video} muted playsInline aria-hidden="true" /></div>
      <p role="status">{stato}</p>
      {dettagli && <p class="nota">Dati tecnici: {dettagli}</p>}
      {scatto !== null ? <button key="scatta" type="button" disabled={!scatto} onClick={() => scatto && void scatta(scatto)}>Fotografa il codice</button> : (
        <label key="telefono" class="pulsante">Fotografa il codice
          <input type="file" accept="image/*" capture="environment" onChange={scelta} />
        </label>
      )}
      {dettagli && <label class="pulsante">Scegli una foto già fatta<input type="file" accept="image/*" onChange={scelta} /></label>}
      <button type="button" class="secondario" onClick={aMano}>Scrivi a mano</button>
      <button type="button" class="secondario" onClick={chiudi}>Chiudi</button>
    </dialog>
  );
}
