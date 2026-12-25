import { GIORNO, MINUTO } from '../src/dominio/promemoria';
import { type DaInviare, DURATA_SECONDI, invia, type Iscrizione } from './invio';
import { firmaVapid } from './webpush';

export const TENTATIVI_MASSIMI = 5;
/** Ogni invio costa tempo di calcolo, e il piano gratuito ne concede 10 ms a giro. */
export const PER_GIRO = 5;

const pronti = new WeakMap<D1Database, Promise<unknown>>();

/** Crea le tabelle se mancano, una volta per avvio del server. Quelle della fase 1 non si toccano. */
export function preparaDatabase(db: D1Database): Promise<unknown> {
  let lavoro = pronti.get(db);
  if (!lavoro) {
    lavoro = db
      .batch([
        db.prepare(`CREATE TABLE IF NOT EXISTS telefoni (
          id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, origine TEXT NOT NULL)`),
        db.prepare(`CREATE TABLE IF NOT EXISTS coda (
          id TEXT PRIMARY KEY, telefono TEXT NOT NULL, previsto INTEGER NOT NULL, stato TEXT NOT NULL DEFAULT 'in_coda',
          tentativi INTEGER NOT NULL DEFAULT 0, preso_alle INTEGER, inviato_alle INTEGER, http INTEGER, motivo TEXT)`),
        db.prepare('CREATE INDEX IF NOT EXISTS coda_da_inviare ON coda (stato, previsto)'),
        db.prepare('CREATE INDEX IF NOT EXISTS coda_telefono ON coda (telefono, stato, previsto)'),
      ])
      .catch((errore: unknown) => {
        pronti.delete(db);
        throw errore;
      });
    pronti.set(db, lavoro);
  }
  return lavoro;
}

export async function registraTelefono(db: D1Database, id: string, i: Iscrizione, adesso: number): Promise<void> {
  await db.batch([
    // Lo stesso telefono con un identificativo nuovo: quello vecchio darebbe avvisi doppi.
    db.prepare('DELETE FROM coda WHERE telefono IN (SELECT id FROM telefoni WHERE endpoint = ?1 AND id <> ?2)').bind(i.endpoint, id),
    db.prepare('DELETE FROM telefoni WHERE endpoint = ?1 AND id <> ?2').bind(i.endpoint, id),
    // Dopo una pausa non devono arrivare tutti insieme gli avvisi vecchi.
    db.prepare("DELETE FROM coda WHERE telefono = ?1 AND stato = 'in_coda' AND previsto < ?2").bind(id, adesso - 60 * MINUTO),
    db
      .prepare('INSERT OR REPLACE INTO telefoni (id, endpoint, p256dh, auth, origine) VALUES (?, ?, ?, ?, ?)')
      .bind(id, i.endpoint, i.p256dh, i.auth, i.origine),
  ]);
}

export const iscritto = async (db: D1Database, telefono: string): Promise<boolean> =>
  (await db.prepare('SELECT 1 FROM telefoni WHERE id = ?').bind(telefono).first()) !== null;

/** Applica le differenze calcolate dal telefono. Ripetere la stessa richiesta non cambia nulla. */
export async function modificaCoda(
  db: D1Database,
  telefono: string,
  aggiungi: [string, number][],
  togli: string[],
  adesso: number,
): Promise<void> {
  await db.batch([
    db
      .prepare("DELETE FROM coda WHERE telefono = ?1 AND stato = 'in_coda' AND id IN (SELECT value FROM json_each(?2))")
      .bind(telefono, JSON.stringify(togli)),
    db
      .prepare(
        `INSERT INTO coda (id, telefono, previsto)
         SELECT json_extract(value, '$[0]'), ?1, json_extract(value, '$[1]') FROM json_each(?2) WHERE true
         ON CONFLICT (id) DO NOTHING`,
      )
      .bind(telefono, JSON.stringify(aggiungi)),
    db.prepare("DELETE FROM coda WHERE telefono = ?1 AND stato IN ('inviato', 'errore') AND previsto < ?2").bind(telefono, adesso - 7 * GIORNO),
  ]);
}

export interface VoceRegistro {
  id: string;
  previsto: number;
  stato: 'in_invio' | 'inviato' | 'errore';
  tentativi: number;
  inviatoAlle: number | null;
  http: number | null;
  motivo: string | null;
}

export async function statoCoda(db: D1Database, telefono: string): Promise<{ inCoda: string[]; registro: VoceRegistro[] }> {
  const [coda, registro] = await db.batch([
    db.prepare("SELECT id FROM coda WHERE telefono = ? AND stato = 'in_coda' ORDER BY previsto").bind(telefono),
    db
      .prepare(
        `SELECT id, previsto, stato, tentativi, inviato_alle AS inviatoAlle, http, motivo FROM coda
         WHERE telefono = ? AND stato <> 'in_coda' ORDER BY previsto DESC LIMIT 30`,
      )
      .bind(telefono),
  ]);
  return { inCoda: (coda!.results as { id: string }[]).map((r) => r.id), registro: registro!.results as VoceRegistro[] };
}

/** Un giro del cron: prende gli avvisi arrivati a scadenza e li invia. */
export async function inviaScaduti(
  db: D1Database,
  chiavePrivata: string,
  adesso: number,
  chiama: typeof fetch = fetch,
): Promise<void> {
  // La presa in carico è atomica: due giri sovrapposti non inviano lo stesso avviso.
  // Se un giro si interrompe a metà, l'avviso torna disponibile dopo due minuti.
  const { results: presi } = await db
    .prepare(
      `UPDATE coda SET stato = 'in_invio', preso_alle = ?1, tentativi = tentativi + 1
       WHERE id IN (
         SELECT id FROM coda
         WHERE previsto <= ?1 AND tentativi < ?3 AND telefono IN (SELECT id FROM telefoni)
           AND (stato = 'in_coda' OR (stato = 'in_invio' AND preso_alle <= ?2))
         ORDER BY previsto LIMIT ?4)
       RETURNING id, telefono, previsto, tentativi`,
    )
    .bind(adesso, adesso - 2 * MINUTO, TENTATIVI_MASSIMI, PER_GIRO)
    .all<DaInviare & { telefono: string }>();
  if (presi.length === 0) return;

  const { results } = await db
    .prepare('SELECT * FROM telefoni WHERE id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(presi.map((p) => p.telefono)))
    .all<Iscrizione & { id: string }>();
  const telefoni = new Map(results.map((t) => [t.id, t]));
  // La firma dipende solo dal servizio push: si calcola una volta per telefono, non per ogni avviso.
  const firme = new Map(
    results.map((t) => [t.id, firmaVapid(t.endpoint, t.origine, chiavePrivata, Date.now() + DURATA_SECONDI * 1000)]),
  );
  for (const f of firme.values()) f.catch(() => undefined);

  await Promise.all(
    presi.map(async (p) => {
      const telefono = telefoni.get(p.telefono);
      const esito = telefono
        ? await invia(p, telefono, firme.get(p.telefono)!, chiama)
        : ({ tipo: 'errore', http: null, motivo: 'nessuna iscrizione' } as const);
      if (esito.tipo === 'inviato') {
        await db
          .prepare("UPDATE coda SET stato = 'inviato', inviato_alle = ?, http = ?, motivo = NULL WHERE id = ?")
          .bind(Date.now(), esito.http, p.id)
          .run();
        return;
      }
      const stato = esito.tipo === 'riprova' && p.tentativi < TENTATIVI_MASSIMI ? 'in_coda' : 'errore';
      await db.prepare('UPDATE coda SET stato = ?, http = ?, motivo = ? WHERE id = ?').bind(stato, esito.http, esito.motivo, p.id).run();
      if (esito.tipo === 'iscrizione-scaduta' && telefono) {
        await db.prepare('DELETE FROM telefoni WHERE id = ? AND endpoint = ?').bind(telefono.id, telefono.endpoint).run();
      }
    }),
  );
}
