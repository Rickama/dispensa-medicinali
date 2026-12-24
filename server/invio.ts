import type { Formato } from '../src/dominio/promemoria';
import { cifra, firmaVapid } from './webpush';

export interface Iscrizione {
  endpoint: string;
  p256dh: string;
  auth: string;
  origine: string;
}

export interface DaInviare {
  id: string;
  previsto: number;
  formato: Formato;
  tentativi: number;
}

export type Esito =
  | { tipo: 'inviato'; http: number }
  | { tipo: 'riprova' | 'errore' | 'iscrizione-scaduta'; http: number | null; motivo: string };

/** Solo il servizio push di Apple: il server non deve poter chiamare indirizzi qualsiasi. */
export function endpointAmmesso(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return url.protocol === 'https:' && url.port === '' && url.username === '' && url.hostname.endsWith('.push.apple.com');
}

/** Se il telefono è spento o senza rete, Apple conserva la notifica per questo tempo. */
const DURATA_SECONDI = 12 * 60 * 60;

/**
 * A, Declarative Web Push: se il service worker non risponde, iOS mostra questo testo generico.
 * B, classico: solo identificativo e orario, la notifica la crea sempre il service worker.
 */
function componi({ id, previsto, formato }: DaInviare, origine: string): object {
  if (formato === 'B') return { id, previsto };
  return {
    web_push: 8030,
    mutable: true,
    notification: {
      // Le versioni meno recenti di iOS leggono "mutable" solo qui dentro.
      mutable: true,
      title: 'Armadietto',
      body: "Hai un promemoria. Apri l'app.",
      navigate: `${origine}/`,
      tag: id,
      data: { id, previsto },
    },
  };
}

const descrivi = (errore: unknown) => (errore instanceof Error ? errore.message : 'sconosciuto').slice(0, 100);

export async function invia(
  promemoria: DaInviare,
  iscrizione: Iscrizione,
  chiavePrivata: string,
  chiama: typeof fetch = fetch,
): Promise<Esito> {
  let corpo: Uint8Array<ArrayBuffer>;
  let firma: string;
  try {
    const messaggio = JSON.stringify(componi(promemoria, iscrizione.origine));
    [corpo, firma] = await Promise.all([
      cifra(messaggio, iscrizione),
      firmaVapid(iscrizione.endpoint, iscrizione.origine, chiavePrivata, Date.now() + DURATA_SECONDI * 1000),
    ]);
  } catch (errore) {
    // Dati o chiavi sbagliati: riprovare non serve.
    return { tipo: 'errore', http: null, motivo: `preparazione: ${descrivi(errore)}` };
  }
  try {
    const risposta = await chiama(iscrizione.endpoint, {
      method: 'POST',
      headers: {
        Authorization: firma,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(DURATA_SECONDI),
        Topic: promemoria.id,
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
