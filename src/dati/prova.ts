import type { Formato } from '../dominio/promemoria';

/**
 * Archivio locale della sola fase 1, letto sia dalla pagina sia dal service worker.
 * È separato dal database definitivo, che arriva con la fase 2.
 */
const NOME = 'armadietto-prova';

export interface PromemoriaLocale {
  id: string;
  previsto: number;
  formato?: Formato;
  /** Resta sul telefono: il server non lo riceve mai. */
  testo: string;
  ricevutoAlle?: number;
}

let aperto: Promise<IDBDatabase> | undefined;

function apri(): Promise<IDBDatabase> {
  aperto ??= new Promise<IDBDatabase>((risolvi, rifiuta) => {
    const richiesta = indexedDB.open(NOME, 1);
    richiesta.onupgradeneeded = () => {
      richiesta.result.createObjectStore('impostazioni');
      richiesta.result.createObjectStore('promemoria', { keyPath: 'id' });
    };
    richiesta.onsuccess = () => {
      const db = richiesta.result;
      db.onversionchange = () => db.close();
      db.onclose = () => (aperto = undefined);
      risolvi(db);
    };
    richiesta.onerror = () => rifiuta(richiesta.error);
  }).catch((errore: unknown) => {
    aperto = undefined;
    throw errore;
  });
  return aperto;
}

async function esegui<T>(archivio: string, modo: IDBTransactionMode, azione: (a: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await apri();
  return new Promise<T>((risolvi, rifiuta) => {
    const transazione = db.transaction(archivio, modo);
    const richiesta = azione(transazione.objectStore(archivio));
    transazione.oncomplete = () => risolvi(richiesta.result);
    transazione.onabort = () => rifiuta(transazione.error);
  });
}

export const leggiCodice = () => esegui<string | undefined>('impostazioni', 'readonly', (a) => a.get('codice'));
export const salvaCodice = (codice: string) => esegui('impostazioni', 'readwrite', (a) => a.put(codice, 'codice'));

/** Cosa ha visto il service worker a ogni notifica ricevuta: serve solo a capire i problemi. */
export interface VoceDiario {
  alle: number;
  /** Dove si trovava il contenuto del messaggio. */
  contenuto: 'dati' | 'notifica' | 'assente';
  testoLocale: 'trovato' | 'non trovato' | 'errore' | 'senza identificativo';
}

export const leggiDiario = async () =>
  (await esegui<VoceDiario[] | undefined>('impostazioni', 'readonly', (a) => a.get('diario'))) ?? [];
export const annota = async (voce: VoceDiario) => {
  const diario = [voce, ...(await leggiDiario())].slice(0, 10);
  await esegui('impostazioni', 'readwrite', (a) => a.put(diario, 'diario'));
};

export const leggiPromemoria = (id: string) =>
  esegui<PromemoriaLocale | undefined>('promemoria', 'readonly', (a) => a.get(id));
export const tuttiIPromemoria = () => esegui<PromemoriaLocale[]>('promemoria', 'readonly', (a) => a.getAll());
export const salvaPromemoria = (p: PromemoriaLocale) => esegui('promemoria', 'readwrite', (a) => a.put(p));
export const togliPromemoria = (id: string) => esegui('promemoria', 'readwrite', (a) => a.delete(id));
