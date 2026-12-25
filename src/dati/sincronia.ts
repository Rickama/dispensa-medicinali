/** Tiene la coda del server uguale agli avvisi ricavati dai dati. Al server vanno solo identificativi casuali e orari. */
import { type Accesso, descrivi, ErroreServer, inviaIscrizione, leggiStato, modificaCoda, type StatoServer } from '../api';
import { casuale } from '../chiavi';
import { ancoraValido, eventi, type Programmato, programmati } from '../dominio/avvisi-programmati';
import { base64url } from '../dominio/base64url';
import { GIORNI_IN_CODA, GIORNO, traMinuti } from '../dominio/promemoria';
import type { Promemoria } from '../dominio/tipi';
import { cambiaMostrati, cambiaPromemoria, leggiImpostazione, leggiTutto, salvaImpostazione, tuttiIPromemoria } from './archivio';

export type StatoPromemoria =
  | { tipo: 'spenti'; motivo: string }
  | { tipo: 'attivi'; fino: number }
  | { tipo: 'indietro'; motivo: string };

const PER_RICHIESTA = 400;

export const pushDisponibile = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function stessaChiave(iscrizione: PushSubscription, chiave: string): boolean {
  const attuale = iscrizione.options.applicationServerKey;
  return attuale !== null && base64url(new Uint8Array(attuale)) === chiave;
}

/** Il codice inserito nella prova della fase 1, per non chiederlo di nuovo. Quel database non si tocca. */
async function codiceDellaProva(): Promise<string | undefined> {
  const nome = 'armadietto-prova';
  if (!(await indexedDB.databases?.().catch(() => []))?.some((d) => d.name === nome)) return undefined;
  return new Promise((risolvi) => {
    const apertura = indexedDB.open(nome);
    apertura.onerror = () => risolvi(undefined);
    apertura.onsuccess = () => {
      const db = apertura.result;
      try {
        const lettura = db.transaction('impostazioni').objectStore('impostazioni').get('codice');
        lettura.onsuccess = () => risolvi(typeof lettura.result === 'string' ? lettura.result : undefined);
        lettura.onerror = () => risolvi(undefined);
      } catch {
        risolvi(undefined);
      }
      db.close();
    };
  });
}

export async function leggiAccesso(): Promise<Accesso | null> {
  let codice = await leggiImpostazione('codice');
  if (!codice) {
    codice = await codiceDellaProva();
    if (!codice) return null;
    await salvaImpostazione('codice', codice);
  }
  return { codice, telefono: await identificativo() };
}

async function identificativo(): Promise<string> {
  const salvato = await leggiImpostazione('telefono');
  if (salvato) return salvato;
  const nuovo = casuale(16);
  await salvaImpostazione('telefono', nuovo);
  return nuovo;
}

/** Salva il codice solo se il server lo accetta. */
export async function entra(codice: string): Promise<void> {
  await leggiStato({ codice, telefono: await identificativo() });
  await salvaImpostazione('codice', codice);
}

/** Da chiamare dopo un tocco, con il permesso già concesso. */
async function iscrivi(chi: Accesso, stato: StatoServer): Promise<void> {
  const pronto = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(r, 15_000, null))]);
  if (!pronto) throw new Error("l'app non ha finito di installarsi: chiudila e riaprila.");
  const { pushManager } = pronto;
  let iscrizione = await pushManager.getSubscription();
  if (iscrizione && !stessaChiave(iscrizione, stato.chiavePubblica)) {
    await iscrizione.unsubscribe();
    iscrizione = null;
  }
  iscrizione ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: stato.chiavePubblica });
  if (stato.iscritto && (await leggiImpostazione('endpoint')) === iscrizione.endpoint) return;
  await inviaIscrizione(chi, iscrizione.toJSON());
  await salvaImpostazione('endpoint', iscrizione.endpoint);
}

const stesso = (a: Programmato) => `${a.tipo}|${a.dose}|${a.quando}`;

async function confronta(chi: Accesso, inCoda: string[]): Promise<void> {
  const adesso = Date.now();
  const dati = await leggiTutto();
  const righe = await tuttiIPromemoria();
  const chiavi = new Set(eventi(dati, adesso).map((e) => e.chiave));
  // Un problema risolto si dimentica: se si ripresenta, va comunicato di nuovo.
  const mostrati = await cambiaMostrati((prima) => prima.filter((c) => chiavi.has(c)));

  const esistenti = new Map(righe.filter((r) => r.quando > adesso).map((r) => [stesso(r), r]));
  const voluti = programmati(dati, adesso, mostrati).map(
    (p): Promemoria => esistenti.get(stesso(p)) ?? { ...p, id: casuale(16), inviato: false, ricevuto: null },
  );
  // Prima sul telefono: quando arriva l'avviso, il testo deve essere già pronto.
  await cambiaPromemoria(voluti.filter((p) => !esistenti.has(stesso(p))));

  const tenere = new Set(voluti.map((p) => p.id));
  for (const r of righe) {
    // Tra l'orario e l'invio passano circa 30 secondi: un avviso ancora giusto non va tolto proprio allora.
    if (r.tipo === 'prova' || (r.quando <= adesso && ancoraValido(r, dati))) tenere.add(r.id);
  }
  const presenti = new Set(inCoda);
  const aggiungi = voluti.filter((p) => !presenti.has(p.id));
  const togli = inCoda.filter((id) => !tenere.has(id));
  for (let i = 0; i < Math.max(aggiungi.length, togli.length); i += PER_RICHIESTA) {
    const parte = aggiungi.slice(i, i + PER_RICHIESTA);
    await modificaCoda(chi, parte.map((p) => [p.id, p.quando]), togli.slice(i, i + PER_RICHIESTA));
  }
  await cambiaPromemoria(
    voluti.filter((p) => !p.inviato).map((p) => ({ ...p, inviato: true })),
    righe.filter((r) => (r.quando > adesso ? !tenere.has(r.id) : r.quando < adesso - 7 * GIORNO)).map((r) => r.id),
  );
  await salvaImpostazione('sincronizzato', adesso);
}

/** Senza rete: ciò che il server sa già è ancora giusto? */
async function tuttoInviato(): Promise<number | null> {
  const ultimo = await leggiImpostazione('sincronizzato');
  if (!ultimo) return null;
  const adesso = Date.now();
  const fino = ultimo + GIORNI_IN_CODA * GIORNO;
  const dati = await leggiTutto();
  const diDosi = (p: Programmato) => (p.tipo === 'dose' || p.tipo === 'secondo') && p.quando > adesso && p.quando < fino;
  const inviati = new Set((await tuttiIPromemoria()).filter((r) => diDosi(r) && r.inviato).map(stesso));
  const voluti = new Set(programmati(dati, adesso, []).filter(diDosi).map(stesso));
  return fino > adesso && inviati.size === voluti.size && [...voluti].every((v) => inviati.has(v)) ? fino : null;
}

/** Toglie dallo schermo le notifiche di dosi appena segnate. */
async function togliNotificheSuperate(): Promise<void> {
  const registrazione = await navigator.serviceWorker.getRegistration();
  const mostrate = (await registrazione?.getNotifications()) ?? [];
  if (mostrate.length === 0) return;
  const { dosi } = await leggiTutto();
  const chiuse = new Set(dosi.filter((d) => d.stato !== 'aperta').map((d) => d.id));
  for (const n of mostrate) if (chiuse.has(n.tag)) n.close();
}

async function giro(): Promise<StatoPromemoria> {
  if (!pushDisponibile()) return { tipo: 'spenti', motivo: "Qui le notifiche non sono disponibili. Su iPhone apri l'app dalla schermata Home." };
  await togliNotificheSuperate().catch(() => undefined);
  const chi = await leggiAccesso();
  if (!chi) return { tipo: 'spenti', motivo: 'Inserisci il codice di accesso.' };
  if (Notification.permission === 'denied') return { tipo: 'spenti', motivo: 'Le notifiche sono bloccate nelle impostazioni del telefono.' };
  if (Notification.permission !== 'granted') return { tipo: 'spenti', motivo: 'Attiva le notifiche.' };
  try {
    const stato = await leggiStato(chi);
    await iscrivi(chi, stato);
    await confronta(chi, stato.inCoda);
    return { tipo: 'attivi', fino: Date.now() + GIORNI_IN_CODA * GIORNO };
  } catch (errore) {
    if (errore instanceof ErroreServer && errore.codice === 'rete') {
      const fino = await tuttoInviato();
      return fino ? { tipo: 'attivi', fino } : { tipo: 'indietro', motivo: 'Serve la rete: finché non torna valgono gli avvisi di prima.' };
    }
    return { tipo: 'indietro', motivo: descrivi(errore) };
  }
}

let inCorso: Promise<StatoPromemoria> | null = null;
let daRifare = false;

/** Una sola esecuzione alla volta. Se i dati cambiano nel frattempo, riparte. */
export function sincronizza(): Promise<StatoPromemoria> {
  daRifare = true;
  inCorso ??= (async () => {
    try {
      let stato: StatoPromemoria;
      do {
        daRifare = false;
        stato = await giro();
      } while (daRifare);
      return stato;
    } finally {
      inCorso = null;
    }
  })();
  return inCorso;
}

/** Prova dalla schermata Notifiche. */
export async function programmaProva(): Promise<number> {
  const chi = await leggiAccesso();
  if (!chi) throw new ErroreServer('codice-errato');
  const quando = traMinuti(Date.now(), 2);
  const riga: Promemoria = { id: casuale(16), tipo: 'prova', quando, terapia: null, dose: null, previsto: null, inviato: false, ricevuto: null };
  await cambiaPromemoria([riga]);
  await modificaCoda(chi, [[riga.id, quando]], []);
  await cambiaPromemoria([{ ...riga, inviato: true }]);
  return quando;
}

export async function leggiRegistro() {
  const chi = await leggiAccesso();
  if (!chi) return [];
  const locali = new Map((await tuttiIPromemoria()).map((p) => [p.id, p]));
  return (await leggiStato(chi)).registro.map((voce) => ({ ...voce, locale: locali.get(voce.id) ?? null }));
}
