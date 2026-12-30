import type { TargetedEvent } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type DateLette, nomiSimili, valutaDate } from '../dominio/scritte';
import { nomiElenco } from './file';
import { apriFotocamera, attesa, distanze, motivo, regola } from './fotocamera';
import type { LettoreTesto } from './testo';

export type Cosa = 'scadenza' | 'nome';

/** Scatti per ogni tocco: se il primo è sfocato si prova un'altra distanza di fuoco. */
const SCATTI = 5;
/** Tempo perché la lente si sposti. */
const FUOCO = 500;

const FRASI = {
  scadenza: { titolo: 'Fotografa la scadenza', aiuto: 'Metti la scadenza dentro la cornice, tieni fermo il telefono e tocca Leggi.', niente: 'Non trovo una data leggibile. Avvicinati, con più luce e senza riflessi, oppure scrivila a mano.', scegli: 'Lettura incerta. Tocca la scadenza solo se è uguale a quella sulla scatola.' },
  nome: { titolo: 'Fotografa il nome', aiuto: 'Metti il nome del medicinale dentro la cornice, tieni fermo il telefono e tocca Leggi.', niente: 'Non riesco a leggere il nome. Avvicinati, con più luce e senza riflessi, oppure scrivilo a mano.', scegli: 'Tocca il nome solo se è uguale a quello sulla scatola.' },
};

/** La riga con più lettere: serve quando il nome non è nell'elenco. */
const rigaMigliore = (letture: string[]) => letture.flatMap((t) => t.split('\n')).map((r) => r.replace(/\s+/g, ' ').trim())
  .filter((r) => /\p{L}{3}/u.test(r)).sort((a, b) => b.replace(/[^\p{L}]/gu, '').length - a.replace(/[^\p{L}]/gu, '').length)[0]?.slice(0, 60);

interface Proposta { valore: string; testo: string }

/** Legge una scritta dentro la cornice. Le foto non si salvano e non escono dal telefono. */
export function Scritta({ cosa, oggi, scelto, chiudi }: { cosa: Cosa; oggi: string; scelto: (valore: string) => void; chiudi: () => void }) {
  const frasi = FRASI[cosa];
  const finestra = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const traccia = useRef<MediaStreamTrack>(null);
  const lettore = useRef<LettoreTesto>(null);
  const nomi = useRef<string[]>([]);
  const aperta = useRef(true);
  const [stato, setStato] = useState('Preparo la lettura… La prima volta scarico circa 3 MB.');
  const [pronto, setPronto] = useState(false);
  const [accesa, setAccesa] = useState<boolean | undefined>();
  const [leggendo, setLeggendo] = useState(false);
  const [proposte, setProposte] = useState<Proposta[]>([]);
  const [visibile, setVisibile] = useState(document.visibilityState === 'visible');

  useLayoutEffect(() => finestra.current!.showModal(), []);
  useEffect(() => {
    const cambia = () => setVisibile(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', cambia);
    void (async () => {
      try {
        // Senza elenco si può comunque usare il testo letto.
        if (cosa === 'nome') nomi.current = await nomiElenco().catch(() => []);
        const { preparaTesto } = await import('./testo');
        const l = await preparaTesto();
        if (!aperta.current) return l.chiudi();
        lettore.current = l;
        setPronto(true);
      } catch (errore) {
        setStato(errore instanceof TypeError ? 'Per la prima lettura serve la rete. Ora puoi scrivere a mano.' : 'La lettura delle scritte non parte su questo telefono. Puoi scrivere a mano.');
      }
    })();
    return () => {
      aperta.current = false;
      lettore.current?.chiudi();
      document.removeEventListener('visibilitychange', cambia);
    };
  }, []);

  // La fotocamera resta accesa solo con la finestra aperta e in primo piano.
  useEffect(() => {
    if (!pronto || !visibile) return;
    let attiva = true;
    let flusso: MediaStream | undefined;
    const spegni = () => flusso?.getTracks().forEach((t) => t.stop());
    void (async () => {
      try {
        flusso = await apriFotocamera();
        if (!attiva) return spegni();
        traccia.current = flusso.getVideoTracks()[0]!;
        await regola(traccia.current);
        const v = video.current!;
        v.srcObject = flusso;
        await v.play();
        if (!attiva) return;
        setAccesa(true);
        setStato(frasi.aiuto);
      } catch (errore) {
        if (!attiva) return;
        setAccesa(false);
        setStato(motivo(errore, 'la scritta'));
      }
    })();
    return () => {
      attiva = false;
      // Con la fotocamera negata resta il campo della foto, che non deve sparire mentre è aperta.
      setAccesa((a) => (a === false ? false : undefined));
      spegni();
    };
  }, [pronto, visibile]);

  const esamina = (letture: string[]): DateLette => {
    if (cosa === 'scadenza') return valutaDate(letture, oggi);
    return { certa: '', possibili: nomiSimili(nomi.current, letture.join('\n')) };
  };

  /** Ripete `scatta` finché la lettura non basta. Un nome non è mai certo: lo sceglie sempre l'utente. */
  const leggi = async (scatta: (volta: number) => Promise<string[] | null>, volte: number) => {
    setLeggendo(true);
    setProposte([]);
    setStato('Leggo… Tieni fermo il telefono.');
    const letture: string[] = [];
    try {
      let esito: DateLette = { certa: '', possibili: [] };
      for (let volta = 0; volta < volte; volta++) {
        const nuove = await scatta(volta);
        if (!aperta.current) return;
        if (!nuove) break;
        letture.push(...nuove);
        esito = esamina(letture);
        if (esito.certa) return scelto(esito.certa);
        // Una lettura incerta merita un secondo scatto, non tutti.
        if (esito.possibili.length > 0 && volta > 0) break;
      }
      const trovate = esito.possibili.map((valore) => ({
        valore,
        testo: cosa === 'nome' ? valore : `${valore.split('-').reverse().join('/')}${valore < oggi.slice(0, valore.length) ? ', già passata' : ''}`,
      }));
      const riga = cosa === 'nome' && rigaMigliore(letture);
      if (riga && !esito.possibili.includes(riga)) trovate.push({ valore: riga, testo: `Usa il testo letto: ${riga}` });
      setProposte(trovate);
      setStato(trovate.length > 0 ? frasi.scegli : frasi.niente);
    } catch {
      if (aperta.current) setStato('Non riesco a leggere questa foto. Riprova o scrivi a mano.');
    } finally {
      if (aperta.current) setLeggendo(false);
    }
  };

  const daVideo = () => leggi(async (volta) => {
    const v = video.current!;
    const prove = distanze(traccia.current!);
    if (volta > 0) {
      if (prove.length > 1) await regola(traccia.current!, prove[(volta + 1) % prove.length]);
      await attesa(FUOCO);
    }
    const lato = Math.min(v.videoWidth, v.videoHeight);
    if (!aperta.current || lato === 0) return null;
    // Come la cornice nello stile: tutta la larghezza, un terzo dell'altezza.
    return lettore.current!.leggi(v, { x: (v.videoWidth - lato) / 2, y: (v.videoHeight - lato / 3) / 2, l: lato, a: lato / 3 });
  }, SCATTI);

  const daFoto = (e: TargetedEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (file) void leggi(async () => {
      const foto = await createImageBitmap(file);
      try {
        return await lettore.current!.leggi(foto, { x: 0, y: 0, l: foto.width, a: foto.height });
      } finally {
        foto.close();
      }
    }, 1);
  };

  return (
    <dialog ref={finestra} class="scansione" aria-label={frasi.titolo} onCancel={(e) => {
      // Arriva qui anche l'annullamento della foto, che non deve chiudere la finestra.
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      chiudi();
    }}>
      <div class="inquadratura cornice"><video ref={video} muted playsInline aria-hidden="true" /></div>
      <p role="status">{stato}</p>
      {proposte.map((p) => <button key={p.valore} type="button" onClick={() => scelto(p.valore)}>{p.testo}</button>)}
      {accesa === false
        ? <label class="pulsante">Fotografa la scritta<input type="file" accept="image/*" capture="environment" disabled={leggendo} onChange={daFoto} /></label>
        : <button type="button" class={proposte.length > 0 ? 'secondario' : undefined} disabled={!accesa || leggendo} onClick={() => void daVideo()}>{proposte.length > 0 ? 'Leggi di nuovo' : 'Leggi'}</button>}
      <button type="button" class="secondario" onClick={chiudi}>Scrivi a mano</button>
    </dialog>
  );
}
