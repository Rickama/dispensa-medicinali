import { type ComponentChildren, createContext } from 'preact';
import { useContext, useId, useState } from 'preact/hooks';
import type { StatoPromemoria } from '../dati/sincronia';
import type { Dati, Frequenza } from '../dominio/tipi';
import { dataDi, istante, oraDi } from '../dominio/tempo';

export interface Contesto {
  dati: Dati & { ultimoBackup: number | null };
  adesso: number;
  /** Null finché il primo controllo non è finito. */
  promemoria: StatoPromemoria | null;
  avvisa: (testo: string, errore?: boolean) => void;
  /** Esegue una modifica, ricarica i dati e mostra l'eventuale errore. Restituisce true se è riuscita. */
  esegui: (lavoro: () => Promise<unknown>) => Promise<boolean>;
}
export const App = createContext<Contesto>(null as unknown as Contesto);
export const useApp = () => useContext(App);

export const vai = (percorso: string) => void (location.hash = `#/${percorso}`);
export const nuovoId = () => crypto.randomUUID();

export const perNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'it');
export const dataBreve = (data: string) => data.split('-').reverse().join('/');
/** "08:00", oppure "24/12 08:00" se non è il giorno indicato. */
export function quando(ms: number, oggi: string): string {
  const data = dataDi(ms);
  if (data === oggi) return oraDi(ms);
  return `${dataBreve(data).slice(0, data.slice(0, 4) === oggi.slice(0, 4) ? 5 : 10)} ${oraDi(ms)}`;
}

const GIORNI = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
export { GIORNI };
export function descriviFrequenza(f: Frequenza): string {
  const orari = 'orari' in f ? `, ore ${[...f.orari].sort().join(', ')}` : '';
  switch (f.tipo) {
    case 'giornaliera':
      return `ogni giorno${orari}`;
    case 'settimana':
      return `${[...f.giorni].sort().map((g) => GIORNI[g - 1]).join(', ')}${orari}`;
    case 'alterni':
      return `a giorni alterni${orari}`;
    case 'mese':
      return `ogni mese, il giorno ${f.giorno}${orari}`;
    case 'ore':
      return `ogni ${f.ore} ore, dall'orario ${f.conta}`;
    case 'bisogno':
      return 'al bisogno';
  }
}

/** Etichetta collegata al suo campo. */
export function Campo({ nome, aiuto, children }: { nome: string; aiuto?: string; children: (id: string) => ComponentChildren }) {
  const id = useId();
  return (
    <div class="campo">
      <label for={id}>{nome}</label>
      {children(id)}
      {aiuto && <small>{aiuto}</small>}
    </div>
  );
}

export function Testo(p: { nome: string; valore: string; cambia: (v: string) => void; aiuto?: string; tipo?: 'date' | 'datetime-local' | 'month' | 'number'; obbligatorio?: boolean; numerico?: boolean }) {
  return (
    <Campo nome={p.nome} aiuto={p.aiuto}>
      {(id) => (
        <input id={id} type={(p.tipo ?? 'text') as 'text'} value={p.valore} required={p.obbligatorio} autocomplete="off"
          inputMode={p.numerico ? 'decimal' : undefined} onInput={(e) => p.cambia(e.currentTarget.value)} />
      )}
    </Campo>
  );
}

export function Scelta<T extends string>(p: { nome: string; valore: T | ''; cambia: (v: T) => void; voci: [T, string][]; aiuto?: string; bloccata?: boolean }) {
  return (
    <Campo nome={p.nome} aiuto={p.aiuto}>
      {(id) => (
        <select id={id} value={p.valore} required disabled={p.bloccata} onChange={(e) => p.cambia(e.currentTarget.value as T)}>
          <option value="" disabled>Scegli…</option>
          {p.voci.map(([v, testo]) => <option key={v} value={v}>{testo}</option>)}
        </select>
      )}
    </Campo>
  );
}

export function Pagina({ titolo, indietro, children }: { titolo: string; indietro: string; children: ComponentChildren }) {
  return (
    <>
      <header>
        <a class="indietro" href={`#/${indietro}`}>‹ Indietro</a>
        <h1>{titolo}</h1>
      </header>
      {children}
    </>
  );
}

const giornoEsteso = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
export const formatoGiorno = (data: string) => giornoEsteso.format(new Date(`${data}T00:00Z`));

/** Data e ora sono sempre italiane, anche se il telefono è altrove. */
export function ModuloOrario({ ms, salva, chiudi }: { ms: number; salva: (ms: number) => Promise<boolean>; chiudi: () => void }) {
  const [bozza, setBozza] = useState(`${dataDi(ms)}T${oraDi(ms)}`);
  return (
    <form class="riga" onSubmit={async (e) => {
      e.preventDefault();
      const [data, ora] = bozza.split('T');
      if (await salva(istante(data!, ora!))) chiudi();
    }}>
      <input type="datetime-local" aria-label="Nuovo orario" required value={bozza} onInput={(e) => setBozza(e.currentTarget.value)} />
      <button type="submit">Salva</button>
      <button type="button" class="secondario" onClick={chiudi}>Chiudi</button>
    </form>
  );
}

/** Un orario che si tocca per correggerlo. */
export function OrarioModificabile({ ms, etichetta, salva }: { ms: number; etichetta: string; salva: (ms: number) => Promise<boolean> }) {
  const { adesso } = useApp();
  const [aperto, setAperto] = useState(false);
  if (aperto) return <ModuloOrario ms={ms} salva={salva} chiudi={() => setAperto(false)} />;
  return (
    <button type="button" class="testo" aria-label={`${etichetta} ${quando(ms, dataDi(adesso))}, cambia orario`} onClick={() => setAperto(true)}>
      {etichetta} {quando(ms, dataDi(adesso))}
    </button>
  );
}
