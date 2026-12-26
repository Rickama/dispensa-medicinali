/**
 * Dati dell'app, solo su questo telefono. Ogni operazione è una sola transazione che rilegge
 * lo stato prima di scrivere: un doppio tocco, o una schermata non aggiornata, non scala due volte.
 */
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { MINUTO } from '../dominio/promemoria';
import { scala } from '../dominio/scorte';
import { dataDi } from '../dominio/tempo';
import { chiudi, doseAperta, type Prevista } from '../dominio/terapie';
import type { Confezione, Dati, Dose, Medicinale, Profilo, Promemoria, Terapia } from '../dominio/tipi';

interface Schema extends DBSchema {
  profili: { key: string; value: Profilo };
  medicinali: { key: string; value: Medicinale };
  confezioni: { key: string; value: Confezione };
  terapie: { key: string; value: Terapia };
  dosi: { key: string; value: Dose };
  impostazioni: { key: string; value: unknown };
  promemoria: { key: string; value: Promemoria };
}

const ARCHIVI = ['profili', 'medicinali', 'confezioni', 'terapie', 'dosi'] as const;
const TUTTI = [...ARCHIVI, 'impostazioni'] as const;

/** Errore da mostrare così com'è all'utente. */
export class Rifiuto extends Error {}
const FUTURO = "L'ora non può essere nel futuro.";

let aperto: Promise<IDBPDatabase<Schema>> | undefined;
function apri(): Promise<IDBPDatabase<Schema>> {
  aperto ??= openDB<Schema>('armadietto', 2, {
    upgrade(db, versione) {
      if (versione < 1) {
        for (const nome of ARCHIVI) db.createObjectStore(nome, { keyPath: 'id' });
        db.createObjectStore('impostazioni');
      }
      if (versione < 2) db.createObjectStore('promemoria', { keyPath: 'id' });
    },
    blocking(_vecchia, _nuova, evento) {
      aperto = undefined;
      (evento.target as IDBDatabase).close();
    },
    terminated: () => (aperto = undefined),
  }).catch((errore: unknown) => {
    aperto = undefined;
    throw errore;
  });
  return aperto;
}

export async function leggiTutto(): Promise<Dati & { ultimoBackup: number | null }> {
  const tx = (await apri()).transaction(TUTTI);
  const [profili, medicinali, confezioni, terapie, dosi, ultimo] = await Promise.all([
    tx.objectStore('profili').getAll(),
    tx.objectStore('medicinali').getAll(),
    tx.objectStore('confezioni').getAll(),
    tx.objectStore('terapie').getAll(),
    tx.objectStore('dosi').getAll(),
    tx.objectStore('impostazioni').get('ultimoBackup'),
  ]);
  return { profili, medicinali, confezioni, terapie, dosi, ultimoBackup: (ultimo as number | undefined) ?? null };
}

export const salvaProfilo = async (p: Profilo) => void (await (await apri()).put('profili', p));
export const salvaMedicinale = async (m: Medicinale) => void (await (await apri()).put('medicinali', m));
export const salvaConfezione = async (c: Confezione) => void (await (await apri()).put('confezioni', c));
export const salvaTerapia = async (t: Terapia) => void (await (await apri()).put('terapie', t));
export const segnaBackup = async (alle: number) => void (await (await apri()).put('impostazioni', alle, 'ultimoBackup'));

/** Valori di questo telefono, esclusi dal backup. */
export interface Impostazioni {
  codice: string;
  /** Identificativo casuale con cui il server distingue i telefoni. */
  telefono: string;
  /** Ultima iscrizione accettata dal server. */
  endpoint: string;
  /** Novità su scorte e scadenze già comunicate. */
  mostrati: string[];
  /** Ultimo confronto riuscito con il server. */
  sincronizzato: number;
}
export const leggiImpostazione = async <K extends keyof Impostazioni>(nome: K) =>
  (await (await apri()).get('impostazioni', nome)) as Impostazioni[K] | undefined;
export const salvaImpostazione = async <K extends keyof Impostazioni>(nome: K, valore: Impostazioni[K]) =>
  void (await (await apri()).put('impostazioni', valore, nome));

/** In una sola transazione: app e service worker possono aggiornarli insieme. */
export async function cambiaMostrati(cambia: (attuali: string[]) => string[]): Promise<string[]> {
  const tx = (await apri()).transaction('impostazioni', 'readwrite');
  const nuovi = [...new Set(cambia(((await tx.store.get('mostrati')) as string[] | undefined) ?? []))];
  await tx.store.put(nuovi, 'mostrati');
  await tx.done;
  return nuovi;
}

export const leggiPromemoria = async (id: string) => (await apri()).get('promemoria', id);
export const tuttiIPromemoria = async () => (await apri()).getAll('promemoria');
export async function cambiaPromemoria(salva: Promemoria[], togli: string[] = []): Promise<void> {
  const tx = (await apri()).transaction('promemoria', 'readwrite');
  for (const p of salva) void tx.store.put(p);
  for (const id of togli) void tx.store.delete(id);
  await tx.done;
}
/** Senza sovrascrivere ciò che l'app può aver cambiato nel frattempo. */
export async function segnaRicevuto(id: string, alle: number): Promise<void> {
  const tx = (await apri()).transaction('promemoria', 'readwrite');
  const p = await tx.store.get(id);
  if (p && p.ricevuto === null) await tx.store.put({ ...p, ricevuto: alle });
  await tx.done;
}

const alMinuto = (ms: number) => Math.floor(ms / MINUTO) * MINUTO;

async function transazione() {
  const tx = (await apri()).transaction(['medicinali', 'confezioni', 'terapie', 'dosi'], 'readwrite');
  // Se qualcosa fallisce a metà si annulla tutto: mai una dose segnata senza la sua scorta.
  tx.done.catch(() => undefined);
  return tx;
}
type Transazione = Awaited<ReturnType<typeof transazione>>;

async function atomica<T>(lavoro: (tx: Transazione) => Promise<T>): Promise<T> {
  const tx = await transazione();
  try {
    const esito = await lavoro(tx);
    await tx.done;
    return esito;
  } catch (errore) {
    try {
      tx.abort();
    } catch {
      // Già chiusa dal browser.
    }
    throw errore;
  }
}

async function dosiDi(tx: Transazione, terapia: string): Promise<Dose[]> {
  return (await tx.objectStore('dosi').getAll()).filter((d) => d.terapia === terapia);
}

/** La dose va ancora segnata? Restituisce la versione aggiornata, o null se nel frattempo è cambiata. */
async function ancoraAperta(tx: Transazione, terapia: string, prevista: Prevista) {
  const t = await tx.objectStore('terapie').get(terapia);
  const registrata = await tx.objectStore('dosi').get(prevista.id);
  if (!t || (registrata && registrata.stato !== 'aperta')) return null;
  if (t.frequenza.tipo === 'ore' && t.frequenza.conta === 'effettivo') {
    const aperta = doseAperta(t, await dosiDi(tx, terapia));
    if (aperta?.id !== prevista.id) return null;
    return { t, registrata, prevista: aperta };
  }
  return { t, registrata, prevista };
}

const nuovaDose = (t: Terapia, p: Prevista): Dose => ({
  ...p, terapia: t.id, effettivo: null, segnata: null, stato: 'aperta', rimandata: null, quantita: t.dose, scarichi: [], mancante: 0,
});

/** Segna una dose e scala la scorta. Restituisce null se era già segnata. */
export function segna(terapia: string, prevista: Prevista, stato: 'presa' | 'saltata', adesso: number, effettivo = adesso): Promise<Dose | null> {
  return atomica(async (tx) => {
    if (effettivo > adesso) throw new Rifiuto(FUTURO);
    const trovata = await ancoraAperta(tx, terapia, prevista);
    if (!trovata) return null;
    const { t } = trovata;
    const dose: Dose = {
      ...nuovaDose(t, trovata.prevista), rimandata: trovata.registrata?.rimandata ?? null, stato, segnata: adesso,
      effettivo: stato === 'presa' ? alMinuto(effettivo) : null,
    };
    const medicinale = await tx.objectStore('medicinali').get(t.medicinale);
    if (stato === 'presa' && medicinale?.contaScorta) {
      const archivio = tx.objectStore('confezioni');
      const confezioni = (await archivio.getAll()).filter((c) => c.medicinale === t.medicinale);
      Object.assign(dose, scala(confezioni, t.dose, dataDi(adesso)));
      for (const s of dose.scarichi) {
        const c = confezioni.find((x) => x.id === s.confezione)!;
        await archivio.put({ ...c, residua: c.residua! - s.quantita });
      }
    }
    await tx.objectStore('dosi').put(dose);
    return dose;
  });
}

export function rimanda(terapia: string, prevista: Prevista, orario: number): Promise<void> {
  return atomica(async (tx) => {
    const trovata = await ancoraAperta(tx, terapia, prevista);
    if (trovata) await tx.objectStore('dosi').put({ ...nuovaDose(trovata.t, trovata.prevista), rimandata: orario });
  });
}

/** Con l'orario effettivo ogni dose dipende dalla precedente: si può toccare solo l'ultima registrata. */
async function controllaUltima(tx: Transazione, dose: Dose, t: Terapia | undefined): Promise<void> {
  if (t?.frequenza.tipo !== 'ore' || t.frequenza.conta !== 'effettivo') return;
  if ((await dosiDi(tx, t.id)).some((d) => d.numero! > dose.numero!)) {
    throw new Rifiuto('La dose successiva è già stata segnata o rimandata: annulla prima quella.');
  }
}

/** Riporta la dose allo stato precedente e restituisce le quantità esatte alle confezioni. */
export function annulla(id: string): Promise<void> {
  return atomica(async (tx) => {
    const dosi = tx.objectStore('dosi');
    const dose = await dosi.get(id);
    if (!dose) return;
    const t = await tx.objectStore('terapie').get(dose.terapia);
    await controllaUltima(tx, dose, t);
    for (const s of dose.scarichi) {
      const c = await tx.objectStore('confezioni').get(s.confezione);
      if (c) await tx.objectStore('confezioni').put({ ...c, residua: (c.residua ?? 0) + s.quantita });
    }
    if (dose.stato !== 'aperta' && dose.rimandata !== null) {
      await dosi.put({ ...dose, stato: 'aperta', effettivo: null, segnata: null, scarichi: [], mancante: 0 });
    } else {
      await dosi.delete(id);
    }
  });
}

export function correggiOra(id: string, effettivo: number, adesso: number): Promise<void> {
  return atomica(async (tx) => {
    if (effettivo > adesso) throw new Rifiuto(FUTURO);
    const dose = await tx.objectStore('dosi').get(id);
    if (dose?.stato !== 'presa') return;
    const t = await tx.objectStore('terapie').get(dose.terapia);
    await controllaUltima(tx, dose, t);
    const previsto = t?.frequenza.tipo === 'bisogno' ? effettivo : dose.previsto;
    await tx.objectStore('dosi').put({ ...dose, effettivo, previsto });
  });
}

async function chiudiSerie(tx: Transazione, id: string, quando: number): Promise<void> {
  const terapie = tx.objectStore('terapie');
  const t = await terapie.get(id);
  if (!t) throw new Rifiuto('La terapia non esiste più.');
  for (const versione of await terapie.getAll()) if (versione.serie === t.serie) await terapie.put(chiudi(versione, quando));
}

/** Chiude le versioni precedenti quando inizia la nuova: lo storico non cambia. */
export function modificaTerapia(vecchia: string, nuova: Terapia): Promise<void> {
  return atomica(async (tx) => {
    await chiudiSerie(tx, vecchia, nuova.da);
    await tx.objectStore('terapie').put(nuova);
  });
}

/** Dopo una scansione: o si salvano entrambi, o nessuno dei due. */
export const salvaInsieme = (medicinale: Medicinale | null, confezione: Confezione): Promise<void> =>
  atomica(async (tx) => {
    if (medicinale) await tx.objectStore('medicinali').put(medicinale);
    await tx.objectStore('confezioni').put(confezione);
  });

export const terminaTerapia = (id: string, adesso: number): Promise<void> => atomica((tx) => chiudiSerie(tx, id, adesso));

/** Elimina anche le terapie e le dosi del profilo. Le scorte non cambiano. */
export async function eliminaProfilo(id: string): Promise<void> {
  const tx = (await apri()).transaction(['profili', 'terapie', 'dosi'], 'readwrite');
  const sue = new Set((await tx.objectStore('terapie').getAll()).filter((t) => t.profilo === id).map((t) => t.id));
  for (const d of await tx.objectStore('dosi').getAll()) if (sue.has(d.terapia)) await tx.objectStore('dosi').delete(d.id);
  for (const t of sue) await tx.objectStore('terapie').delete(t);
  await tx.objectStore('profili').delete(id);
  await tx.done;
}

/** Si elimina solo se nessuna terapia lo usa o l'ha usato, altrimenti si archivia. */
export function eliminaMedicinale(id: string, adesso: number): Promise<'eliminato' | 'archiviato'> {
  return atomica(async (tx) => {
    const terapie = (await tx.objectStore('terapie').getAll()).filter((t) => t.medicinale === id);
    if (terapie.some((t) => t.a === null || t.a > Math.max(t.da, adesso))) throw new Rifiuto('È usato da una terapia in corso: termina prima quella.');
    if (terapie.length > 0) {
      const m = await tx.objectStore('medicinali').get(id);
      if (m) await tx.objectStore('medicinali').put({ ...m, archiviato: true });
      return 'archiviato';
    }
    const confezioni = tx.objectStore('confezioni');
    for (const c of await confezioni.getAll()) if (c.medicinale === id) await confezioni.delete(c.id);
    await tx.objectStore('medicinali').delete(id);
    return 'eliminato';
  });
}

/** Importazione di un backup già controllato: sostituisce tutto, o non cambia nulla. */
export async function sostituisciTutto(dati: Dati, creato: number): Promise<void> {
  const tx = (await apri()).transaction(TUTTI, 'readwrite');
  for (const nome of ARCHIVI) {
    const archivio = tx.objectStore(nome);
    void archivio.clear();
    for (const riga of dati[nome]) void archivio.put(riga as never);
  }
  void tx.objectStore('impostazioni').put(creato, 'ultimoBackup');
  await tx.done;
}
