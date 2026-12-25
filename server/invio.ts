import { cifra } from './webpush';

export interface Iscrizione {
  endpoint: string;
  p256dh: string;
  auth: string;
  origine: string;
}

export interface DaInviare {
  id: string;
  previsto: number;
  tentativi: number;
}

export type Esito =
  | { tipo: 'inviato'; http: number }
  | { tipo: 'riprova' | 'errore' | 'iscrizione-scaduta'; http: number | null; motivo: string };

/** Solo i servizi push di Apple e di Google: il server non deve poter chiamare indirizzi qualsiasi. */
export function endpointAmmesso(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  const servizio = url.hostname.endsWith('.push.apple.com') || url.hostname === 'fcm.googleapis.com';
  return url.protocol === 'https:' && url.port === '' && url.username === '' && servizio;
}

/** Se il telefono è spento o senza rete, Apple e Google conservano la notifica per questo tempo. */
export const DURATA_SECONDI = 12 * 60 * 60;

const descrivi = (errore: unknown) => (errore instanceof Error ? errore.message : 'sconosciuto').slice(0, 100);

export async function invia(
  promemoria: DaInviare,
  iscrizione: Iscrizione,
  firmaPronta: Promise<string>,
  chiama: typeof fetch = fetch,
): Promise<Esito> {
  let corpo: Uint8Array<ArrayBuffer>;
  let firma: string;
  try {
    // Solo identificativo e orario: il testo lo compone sempre il service worker. Il formato Declarative
    // Web Push è scartato, perché su iOS 27.2.1 mostra il testo del server senza avviare il service worker.
    const messaggio = JSON.stringify({ id: promemoria.id, previsto: promemoria.previsto });
    [corpo, firma] = await Promise.all([
      cifra(messaggio, iscrizione),
      firmaPronta,
    ]);
  } catch (errore) {
    // Dati o chiavi sbagliati: riprovare non serve.
    return { tipo: 'errore', http: null, motivo: `preparazione: ${descrivi(errore)}` };
  }
  try {
    // Niente Topic: Google conserva al massimo quattro etichette diverse per telefono, e le altre si perdono.
    const risposta = await chiama(iscrizione.endpoint, {
      method: 'POST',
      headers: {
        Authorization: firma,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(DURATA_SECONDI),
        Urgency: 'high',
      },
      body: corpo,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    const http = risposta.status;
    if (risposta.ok) return { tipo: 'inviato', http };
    const motivo = (await risposta.text().catch(() => '')).slice(0, 120);
    if (http === 404 || http === 410) return { tipo: 'iscrizione-scaduta', http, motivo };
    if (http === 429 || http >= 500) return { tipo: 'riprova', http, motivo };
    return { tipo: 'errore', http, motivo };
  } catch (errore) {
    return { tipo: 'riprova', http: null, motivo: `rete: ${descrivi(errore)}` };
  }
}
