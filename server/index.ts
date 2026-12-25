import { orarioAccettabile } from '../src/dominio/promemoria';
import { inviaScaduti, iscritto, modificaCoda, preparaDatabase, registraTelefono, statoCoda } from './coda';
import { endpointAmmesso } from './invio';
import { chiavePubblica } from './webpush';

export interface Env {
  DB: D1Database;
  /** Secret: codice scelto dall'utente, almeno 16 caratteri. */
  CODICE_ACCESSO?: string;
  /** Secret: chiave privata push in formato JWK. */
  CHIAVE_PUSH?: string;
}

const LUNGHEZZA_MINIMA_CODICE = 16;
const DIMENSIONE_MASSIMA = 65_536;
const MODIFICHE_MASSIME = 500;

const rispondi = (dati: unknown, status = 200) =>
  Response.json(dati, { status, headers: { 'Cache-Control': 'no-store' } });

async function autorizzato(richiesta: Request, codice: string): Promise<boolean> {
  const dato = richiesta.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  const impronta = (t: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  const [a, b] = await Promise.all([impronta(dato), impronta(codice)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function leggiCorpo(richiesta: Request): Promise<Record<string, unknown> | null> {
  const testo = await richiesta.text();
  if (testo.length > DIMENSIONE_MASSIMA) return null;
  try {
    const dati: unknown = JSON.parse(testo);
    return dati && typeof dati === 'object' ? (dati as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const base64url = (v: unknown, minimo: number, massimo: number): v is string =>
  typeof v === 'string' && v.length >= minimo && v.length <= massimo && /^[\w-]+$/.test(v);

const identificativo = (v: unknown): v is string => base64url(v, 22, 22);

async function api(richiesta: Request, env: Env): Promise<Response> {
  const url = new URL(richiesta.url);
  const pubblica = chiavePubblica(env.CHIAVE_PUSH);
  const mancanti = [
    ...((env.CODICE_ACCESSO?.length ?? 0) < LUNGHEZZA_MINIMA_CODICE ? ['CODICE_ACCESSO'] : []),
    ...(pubblica ? [] : ['CHIAVE_PUSH']),
  ];
  if (mancanti.length > 0) return rispondi({ errore: 'da-configurare', mancanti }, 503);
  if (!(await autorizzato(richiesta, env.CODICE_ACCESSO!))) return rispondi({ errore: 'codice-errato' }, 401);

  await preparaDatabase(env.DB);

  // Ogni telefono ha un identificativo casuale e vede solo la propria coda.
  const telefono = richiesta.headers.get('X-Telefono');
  if (!identificativo(telefono)) return rispondi({ errore: 'telefono-non-valido' }, 400);

  switch (`${richiesta.method} ${url.pathname}`) {
    case 'GET /api/stato':
      return rispondi({ chiavePubblica: pubblica, iscritto: await iscritto(env.DB, telefono), ...(await statoCoda(env.DB, telefono)) });
    case 'PUT /api/telefono': {
      const dati = await leggiCorpo(richiesta);
      const chiavi = dati?.keys as Record<string, unknown> | undefined;
      if (!endpointAmmesso(dati?.endpoint) || !base64url(chiavi?.p256dh, 87, 87) || !base64url(chiavi?.auth, 22, 22)) {
        return rispondi({ errore: 'iscrizione-non-valida' }, 400);
      }
      const iscrizione = { endpoint: dati.endpoint, p256dh: chiavi.p256dh, auth: chiavi.auth, origine: url.origin };
      await registraTelefono(env.DB, telefono, iscrizione, Date.now());
      return rispondi({ ok: true });
    }
    case 'POST /api/coda': {
      const { aggiungi, togli } = (await leggiCorpo(richiesta)) ?? {};
      const adesso = Date.now();
      const voce = (v: unknown): v is [string, number] =>
        Array.isArray(v) && v.length === 2 && identificativo(v[0]) && orarioAccettabile(v[1], adesso);
      const elenco = <T>(v: unknown, valido: (x: unknown) => x is T): v is T[] =>
        Array.isArray(v) && v.length <= MODIFICHE_MASSIME && v.every(valido);
      if (!elenco(aggiungi, voce) || !elenco(togli, identificativo)) return rispondi({ errore: 'coda-non-valida' }, 400);
      if (!(await iscritto(env.DB, telefono))) return rispondi({ errore: 'nessuna-iscrizione' }, 409);
      await modificaCoda(env.DB, telefono, aggiungi, togli, adesso);
      return rispondi({ ok: true });
    }
    default:
      return rispondi({ errore: 'non-trovato' }, 404);
  }
}

export default {
  async fetch(richiesta, env) {
    try {
      return await api(richiesta, env);
    } catch (errore) {
      console.error('Errore API', errore instanceof Error ? errore.message : 'sconosciuto');
      return rispondi({ errore: 'errore-del-server' }, 500);
    }
  },
  async scheduled(evento, env) {
    if (!chiavePubblica(env.CHIAVE_PUSH)) return;
    await preparaDatabase(env.DB);
    await inviaScaduti(env.DB, env.CHIAVE_PUSH!, Math.max(evento.scheduledTime, Date.now()));
  },
} satisfies ExportedHandler<Env>;
