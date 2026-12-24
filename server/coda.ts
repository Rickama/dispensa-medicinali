import { type Formato, GIORNI_IN_CODA, GIORNO, MINUTO } from '../src/dominio/promemoria';
import { type DaInviare, invia, type Iscrizione } from './invio';

export const TENTATIVI_MASSIMI = 5;
const PER_GIRO = 10;

const pronti = new WeakMap<D1Database, Promise<unknown>>();

/** Il database già pubblicato non ha questa colonna. */
async function aggiungiFormato(db: D1Database): Promise<void> {
  const presente = await db.prepare("SELECT 1 FROM pragma_table_info('promemoria') WHERE name = 'formato'").first();
  if (presente) return;
  try {
    await db.prepare("ALTER TABLE promemoria ADD COLUMN formato TEXT NOT NULL DEFAULT 'A'").run();
  } catch (errore) {
    // Un'altra esecuzione può averla aggiunta nello stesso momento.
    if (!String(errore).includes('duplicate column')) throw errore;
  }
}

/** Crea le tabelle se mancano, una volta per avvio del server. */
export function preparaDatabase(db: D1Database): Promise<unknown> {
  let lavoro = pronti.get(db);
  if (!lavoro) {
    lavoro = db
      .batch([
        db.prepare(`CREATE TABLE IF NOT EXISTS iscrizione (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, origine TEXT NOT NULL)`),
        db.prepare(`CREATE TABLE IF NOT EXISTS promemoria (
          id TEXT PRIMARY KEY, previsto INTEGER NOT NULL, stato TEXT NOT NULL DEFAULT 'in_coda',
          tentativi INTEGER NOT NULL DEFAULT 0, preso_alle INTEGER, inviato_alle INTEGER, http INTEGER, motivo TEXT)`),
        db.prepare('CREATE INDEX IF NOT EXISTS promemoria_coda ON promemoria (stato, previsto)'),
      ])
      .then(() => aggiungiFormato(db))
      .catch((errore: unknown) => {
        pronti.delete(db);
        throw errore;
      });
    pronti.set(db, lavoro);
  }
  return lavoro;
}

export async function salvaIscrizione(db: D1Database, i: Iscrizione): Promise<void> {
  await db
    .prepare('INSERT OR REPLACE INTO iscrizione (id, endpoint, p256dh, auth, origine) VALUES (1, ?, ?, ?, ?)')
    .bind(i.endpoint, i.p256dh, i.auth, i.origine)
    .run();
}

export const leggiIscrizione = (db: D1Database) =>
  db.prepare('SELECT endpoint, p256dh, auth, origine FROM iscrizione WHERE id = 1').first<Iscrizione>();

export async function accoda(db: D1Database, id: string, previsto: number, adesso: number, formato: Formato = 'A'): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM promemoria WHERE previsto < ?').bind(adesso - GIORNI_IN_CODA * GIORNO),
    db.prepare('INSERT INTO promemoria (id, previsto, formato) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING').bind(id, previsto, formato),
  ]);
}

export interface VoceRegistro {
  id: string;
  previsto: number;
  formato: Formato;
  stato: 'in_coda' | 'in_invio' | 'inviato' | 'errore';
  tentativi: number;
  inviatoAlle: number | null;
  http: number | null;
  motivo: string | null;
}

export async function registro(db: D1Database): Promise<VoceRegistro[]> {
  const { results } = await db
    .prepare(
      'SELECT id, previsto, formato, stato, tentativi, inviato_alle AS inviatoAlle, http, motivo FROM promemoria ORDER BY previsto DESC LIMIT 50',
    )
    .all<VoceRegistro>();
  return results;
}

/** Un giro del cron: prende i promemoria arrivati a scadenza e li invia. */
export async function inviaScaduti(
  db: D1Database,
  chiavePrivata: string,
  adesso: number,
  chiama: typeof fetch = fetch,
): Promise<void> {
  // La presa in carico è atomica: due giri sovrapposti non inviano lo stesso promemoria.
  // Se un giro si interrompe a metà, il promemoria torna disponibile dopo due minuti.
  const { results: presi } = await db
    .prepare(
      `UPDATE promemoria SET stato = 'in_invio', preso_alle = ?1, tentativi = tentativi + 1
       WHERE id IN (
         SELECT id FROM promemoria
         WHERE previsto <= ?1 AND tentativi < ?3
           AND (stato = 'in_coda' OR (stato = 'in_invio' AND preso_alle <= ?2))
         ORDER BY previsto LIMIT ?4)
       RETURNING id, previsto, formato, tentativi`,
    )
    .bind(adesso, adesso - 2 * MINUTO, TENTATIVI_MASSIMI, PER_GIRO)
    .all<DaInviare>();
  if (presi.length === 0) return;

  const iscrizione = await leggiIscrizione(db);
  await Promise.all(
    presi.map(async (p) => {
      const esito = iscrizione
        ? await invia(p, iscrizione, chiavePrivata, chiama)
        : ({ tipo: 'errore', http: null, motivo: 'nessuna iscrizione' } as const);
      if (esito.tipo === 'inviato') {
        await db
          .prepare("UPDATE promemoria SET stato = 'inviato', inviato_alle = ?, http = ?, motivo = NULL WHERE id = ?")
          .bind(Date.now(), esito.http, p.id)
          .run();
        return;
      }
      const stato = esito.tipo === 'riprova' && p.tentativi < TENTATIVI_MASSIMI ? 'in_coda' : 'errore';
      await db
        .prepare('UPDATE promemoria SET stato = ?, http = ?, motivo = ? WHERE id = ?')
        .bind(stato, esito.http, esito.motivo, p.id)
        .run();
      if (esito.tipo === 'iscrizione-scaduta' && iscrizione) {
        await db.prepare('DELETE FROM iscrizione WHERE endpoint = ?').bind(iscrizione.endpoint).run();
      }
    }),
  );
}
