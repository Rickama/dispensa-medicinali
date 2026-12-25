import { render } from 'preact';
import { useCallback, useLayoutEffect, useState } from 'preact/hooks';
import { leggiTutto, Rifiuto } from './dati/archivio';
import { Altro, ModuloProfilo } from './schermate/Altro';
import { App, type Contesto } from './schermate/comuni';
import { DettaglioMedicinale, Inventario, ModuloMedicinale } from './schermate/Inventario';
import { Oggi } from './schermate/Oggi';
import { Storico } from './schermate/Storico';
import { ModuloTerapia, Terapie } from './schermate/Terapie';

const SCHEDE = [['oggi', 'Oggi'], ['inventario', 'Inventario'], ['terapie', 'Terapie'], ['altro', 'Altro']] as const;
const SCHEDA_DI: Record<string, string> = { medicinale: 'inventario', terapia: 'terapie', profilo: 'altro', storico: 'oggi' };

const percorsoAttuale = () => location.hash.replace(/^#\//, '') || 'oggi';

function Schermata({ percorso }: { percorso: string }) {
  const [vista, id = '', azione] = percorso.split('/');
  switch (vista) {
    case 'inventario':
      return <Inventario />;
    case 'medicinale':
      return id === 'nuovo' || azione === 'modifica' ? <ModuloMedicinale key={percorso} id={id} /> : <DettaglioMedicinale key={id} id={id} />;
    case 'terapie':
      return <Terapie />;
    case 'terapia':
      return <ModuloTerapia key={id} id={id} />;
    case 'storico':
      return <Storico />;
    case 'altro':
      return <Altro />;
    case 'profilo':
      return <ModuloProfilo key={id} id={id} />;
    default:
      return <Oggi />;
  }
}

function Armadietto() {
  const [dati, setDati] = useState<Contesto['dati'] | null>(null);
  const [adesso, setAdesso] = useState(Date.now);
  const [percorso, setPercorso] = useState(percorsoAttuale);
  const [avviso, setAvviso] = useState<{ testo: string; errore: boolean } | null>(null);

  const avvisa = useCallback((testo: string, errore = false) => setAvviso({ testo, errore }), []);
  const ricarica = useCallback(async () => {
    setDati(await leggiTutto());
    setAdesso(Date.now());
  }, []);
  const esegui = useCallback(async (lavoro: () => Promise<unknown>) => {
    setAvviso(null);
    try {
      await lavoro();
      await ricarica();
      return true;
    } catch (errore) {
      avvisa(errore instanceof Rifiuto ? errore.message : `Operazione non riuscita: ${errore instanceof Error ? errore.message : errore}`, true);
      await ricarica().catch(() => undefined);
      return false;
    }
  }, []);

  // Subito dopo il primo disegno: un tocco immediato su un collegamento non deve andare perso.
  useLayoutEffect(() => {
    const aggiorna = () => void ricarica().catch((e: unknown) => avvisa(`Impossibile leggere i dati: ${e instanceof Error ? e.message : e}`, true));
    const cambiaPercorso = () => {
      // Una conferma, per esempio "eliminato", deve restare leggibile nella pagina successiva.
      setAvviso((a) => (a?.errore ? null : a));
      setPercorso(percorsoAttuale());
      scrollTo(0, 0);
    };
    const seVisibile = () => document.visibilityState === 'visible' && aggiorna();
    aggiorna();
    // Il giorno può cambiare anche con l'app aperta.
    const orologio = setInterval(() => setAdesso(Date.now()), 20_000);
    addEventListener('hashchange', cambiaPercorso);
    document.addEventListener('visibilitychange', seVisibile);
    return () => {
      clearInterval(orologio);
      removeEventListener('hashchange', cambiaPercorso);
      document.removeEventListener('visibilitychange', seVisibile);
    };
  }, []);

  const vista = percorso.split('/')[0]!;
  const scheda = SCHEDA_DI[vista] ?? vista;
  return (
    <>
      <main>
        <p id="avviso" class={avviso?.errore ? 'errore' : ''} role="status" aria-live="polite" hidden={!avviso}>{avviso?.testo}</p>
        {dati && <App.Provider value={{ dati, adesso, avvisa, esegui }}><Schermata percorso={percorso} /></App.Provider>}
      </main>
      <nav aria-label="Sezioni">
        {SCHEDE.map(([id, nome]) => <a key={id} href={`#/${id}`} aria-current={scheda === id ? 'page' : undefined}>{nome}</a>)}
      </nav>
    </>
  );
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
// Chiede al browser di non cancellare i dati quando lo spazio scarseggia.
void navigator.storage?.persist?.();
render(<Armadietto />, document.getElementById('app')!);
