import { controllaOrario } from '../src/dominio/promemoria';
import { accoda, inviaScaduti, leggiIscrizione, preparaDatabase, registro, salvaIscrizione } from './coda';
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
const DIMENSIONE_MASSIMA = 4096;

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

  switch (`${richiesta.method} ${url.pathname}`) {
    case 'GET /api/stato': {
      const iscrizione = await leggiIscrizione(env.DB);
      return rispondi({ chiavePubblica: pubblica, iscritto: iscrizione !== null, registro: await registro(env.DB) });
    }
    case 'PUT /api/iscrizione': {
      const dati = await leggiCorpo(richiesta);
      const chiavi = dati?.keys as Record<string, unknown> | undefined;
      if (!endpointAmmesso(dati?.endpoint) || !base64url(chiavi?.p256dh, 87, 87) || !base64url(chiavi?.auth, 22, 22)) {
        return rispondi({ errore: 'iscrizione-non-valida' }, 400);
      }
      await salvaIscrizione(env.DB, {
        endpoint: dati.endpoint,
        p256dh: chiavi.p256dh,
        auth: chiavi.auth,
        origine: url.origin,
      });
      return rispondi({ ok: true });
    }
    case 'POST /api/promemoria': {
      const dati = await leggiCorpo(richiesta);
      const adesso = Date.now();
      if (!base64url(dati?.id, 22, 22)) return rispondi({ errore: 'identificativo-non-valido' }, 400);
      if (dati.formato !== 'A' && dati.formato !== 'B') return rispondi({ errore: 'formato-non-valido' }, 400);
      const orario = controllaOrario(dati.previsto, adesso);
      if (orario !== 'valido') return rispondi({ errore: `orario-${orario}` }, 400);
      if (!(await leggiIscrizione(env.DB))) return rispondi({ errore: 'nessuna-iscrizione' }, 409);
      await accoda(env.DB, dati.id, dati.previsto as number, adesso, dati.formato);
      return rispondi({ ok: true }, 201);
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
