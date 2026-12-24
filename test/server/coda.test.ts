import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { accoda, inviaScaduti, leggiIscrizione, preparaDatabase, registro, salvaIscrizione } from '../../server/coda';
import { MINUTO } from '../../src/dominio/promemoria';
import { decifra, nuovaChiavePush, nuovoTelefono, verificaFirma } from './push-finto';

/** Prove sul motore D1 locale di Cloudflare, con un servizio push finto. */
const ORA = Math.floor(Date.now() / MINUTO) * MINUTO;
const ID = 'AAAAAAAAAAAAAAAAAAAAAA';
let piattaforma: Awaited<ReturnType<typeof getPlatformProxy>>;
let db: D1Database;
let chiave: string;
let telefono: Awaited<ReturnType<typeof nuovoTelefono>>;
let chiamate: { url: string; init: RequestInit }[];

const servizio = (stato: number, corpo = '') =>
  (async (url: string, init: RequestInit) => {
    chiamate.push({ url, init });
    return new Response(stato === 204 ? null : corpo, { status: stato });
  }) as unknown as typeof fetch;

beforeAll(async () => {
  piattaforma = await getPlatformProxy({ persist: false });
  db = piattaforma.env.DB as D1Database;
  await preparaDatabase(db);
  chiave = await nuovaChiavePush();
  telefono = await nuovoTelefono();
});
afterAll(() => piattaforma?.dispose());
beforeEach(async () => {
  chiamate = [];
  await db.batch([db.prepare('DELETE FROM promemoria'), db.prepare('DELETE FROM iscrizione')]);
  await salvaIscrizione(db, telefono.iscrizione);
});

describe('coda', () => {
  it('non invia prima del tempo e invia una volta sola', async () => {
    await accoda(db, ID, ORA + MINUTO, ORA);
    await inviaScaduti(db, chiave, ORA + MINUTO - 1, servizio(201));
    expect(chiamate).toHaveLength(0);
    await inviaScaduti(db, chiave, ORA + MINUTO, servizio(201));
    await inviaScaduti(db, chiave, ORA + 2 * MINUTO, servizio(201));
    expect(chiamate).toHaveLength(1);
    expect((await registro(db))[0]).toMatchObject({ id: ID, stato: 'inviato', http: 201, tentativi: 1 });
  });

  it('non duplica con due giri sovrapposti', async () => {
    await accoda(db, ID, ORA, ORA);
    await Promise.all([inviaScaduti(db, chiave, ORA, servizio(201)), inviaScaduti(db, chiave, ORA, servizio(201))]);
    expect(chiamate).toHaveLength(1);
  });

  it('invia anche i promemoria rimasti indietro', async () => {
    await accoda(db, ID, ORA, ORA);
    await inviaScaduti(db, chiave, ORA + 45 * MINUTO, servizio(201));
    expect(chiamate).toHaveLength(1);
  });

  it('riprova dopo un errore temporaneo, al massimo 5 volte', async () => {
    await accoda(db, ID, ORA, ORA);
    await inviaScaduti(db, chiave, ORA, servizio(503));
    expect((await registro(db))[0]).toMatchObject({ stato: 'in_coda', http: 503 });
    for (let i = 1; i < 8; i++) await inviaScaduti(db, chiave, ORA + i * MINUTO, servizio(503));
    expect(chiamate).toHaveLength(5);
    expect((await registro(db))[0]).toMatchObject({ stato: 'errore', tentativi: 5 });
  });

  it('recupera un invio interrotto a metà', async () => {
    await accoda(db, ID, ORA, ORA);
    await db.prepare("UPDATE promemoria SET stato = 'in_invio', preso_alle = ?, tentativi = 1").bind(ORA).run();
    await inviaScaduti(db, chiave, ORA + MINUTO, servizio(201));
    expect(chiamate).toHaveLength(0);
    await inviaScaduti(db, chiave, ORA + 2 * MINUTO, servizio(201));
    expect(chiamate).toHaveLength(1);
  });

  it("elimina l'iscrizione scaduta e non riprova", async () => {
    await accoda(db, ID, ORA, ORA);
    await inviaScaduti(db, chiave, ORA, servizio(410, '{"reason":"Unregistered"}'));
    expect(await leggiIscrizione(db)).toBeNull();
    expect((await registro(db))[0]).toMatchObject({ stato: 'errore', http: 410 });
  });

  it('non riprova un rifiuto definitivo e ne conserva il motivo', async () => {
    await accoda(db, ID, ORA, ORA);
    await inviaScaduti(db, chiave, ORA, servizio(403, '{"reason":"BadJwtToken"}'));
    expect((await registro(db))[0]).toMatchObject({ stato: 'errore', http: 403, motivo: '{"reason":"BadJwtToken"}' });
  });
});

it('funziona con il database già pubblicato, che ha una colonna in più', async () => {
  await db.prepare("ALTER TABLE promemoria ADD COLUMN formato TEXT NOT NULL DEFAULT 'A'").run();
  await accoda(db, ID, ORA, ORA);
  await inviaScaduti(db, chiave, ORA, servizio(201));
  expect((await registro(db))[0]).toMatchObject({ id: ID, stato: 'inviato' });
});

it('distingue un problema di rete da chiavi sbagliate', async () => {
  const senzaRete = (async () => {
    throw new Error('connessione persa');
  }) as unknown as typeof fetch;
  await accoda(db, ID, ORA, ORA);
  await inviaScaduti(db, chiave, ORA, senzaRete);
  expect((await registro(db))[0]).toMatchObject({ stato: 'in_coda', motivo: 'rete: connessione persa' });
  await salvaIscrizione(db, { ...telefono.iscrizione, p256dh: 'AAAA' });
  await inviaScaduti(db, chiave, ORA + MINUTO, servizio(201));
  expect(chiamate).toHaveLength(0);
  expect((await registro(db))[0]).toMatchObject({ stato: 'errore', motivo: expect.stringMatching(/^preparazione: /) });
});

it('il telefono decifra il messaggio, la firma è valida e non ci sono dati personali', async () => {
  await accoda(db, ID, ORA, ORA);
  await inviaScaduti(db, chiave, ORA, servizio(201));
  const { url, init } = chiamate[0]!;
  expect(url).toBe(telefono.iscrizione.endpoint);

  const messaggio = JSON.parse(await decifra(init.body as ArrayBuffer, telefono));
  expect(messaggio).toEqual({ id: ID, previsto: ORA });

  const intestazioni = new Headers(init.headers);
  expect(intestazioni.get('content-encoding')).toBe('aes128gcm');
  expect(intestazioni.get('urgency')).toBe('high');
  const jwt = await verificaFirma(intestazioni.get('authorization')!, chiave);
  expect(jwt.aud).toBe('https://web.push.apple.com');
  expect(jwt.sub).toBe('https://armadietto.example');
  // Apple rifiuta firme che durano più di 24 ore.
  expect(jwt.exp).toBeLessThanOrEqual(Date.now() / 1000 + 24 * 3600);
  expect(jwt.exp).toBeGreaterThan(Date.now() / 1000);
});
