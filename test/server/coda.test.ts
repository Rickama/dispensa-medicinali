import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { inviaScaduti, iscritto, modificaCoda, PER_GIRO, preparaDatabase, registraTelefono, statoCoda } from '../../server/coda';
import { GIORNO, MINUTO } from '../../src/dominio/promemoria';
import { decifra, nuovaChiavePush, nuovoTelefono, verificaFirma } from './push-finto';

/** Prove sul motore D1 locale di Cloudflare, con un servizio push finto. */
const ORA = Math.floor(Date.now() / MINUTO) * MINUTO;
const ID = 'AAAAAAAAAAAAAAAAAAAAAA';
const A = 'telefono-A-0000000000A';
const B = 'telefono-B-0000000000B';
const idN = (n: number) => String(n).padStart(22, '0');
let piattaforma: Awaited<ReturnType<typeof getPlatformProxy>>;
let db: D1Database;
let chiave: string;
let telefono: Awaited<ReturnType<typeof nuovoTelefono>>;
let secondo: Awaited<ReturnType<typeof nuovoTelefono>>;
let chiamate: { url: string; init: RequestInit }[];

const servizio = (stato: number | ((url: string) => number), corpo = '') =>
  (async (url: string, init: RequestInit) => {
    chiamate.push({ url, init });
    const esito = typeof stato === 'number' ? stato : stato(url);
    return new Response(corpo, { status: esito });
  }) as unknown as typeof fetch;
const accoda = (id: string, previsto: number, chi = A) => modificaCoda(db, chi, [[id, previsto]], [], ORA);
const invia = (adesso: number, come: number | ((url: string) => number) = 201, corpo = '') => inviaScaduti(db, chiave, adesso, servizio(come, corpo));
const ultimo = async (chi = A) => (await statoCoda(db, chi)).registro[0];

beforeAll(async () => {
  piattaforma = await getPlatformProxy({ persist: false });
  db = piattaforma.env.DB as D1Database;
  await preparaDatabase(db);
  chiave = await nuovaChiavePush();
  telefono = await nuovoTelefono();
  secondo = await nuovoTelefono();
  secondo.iscrizione.endpoint = 'https://fcm.googleapis.com/fcm/send/prova';
});
afterAll(() => piattaforma?.dispose());
beforeEach(async () => {
  chiamate = [];
  await db.batch([db.prepare('DELETE FROM coda'), db.prepare('DELETE FROM telefoni')]);
  await registraTelefono(db, A, telefono.iscrizione, ORA);
});

describe('invio', () => {
  it('non invia prima del tempo e invia una volta sola', async () => {
    await accoda(ID, ORA + MINUTO);
    await invia(ORA + MINUTO - 1);
    expect(chiamate).toHaveLength(0);
    await invia(ORA + MINUTO);
    await invia(ORA + 2 * MINUTO);
    expect(chiamate).toHaveLength(1);
    expect(await ultimo()).toMatchObject({ id: ID, stato: 'inviato', http: 201, tentativi: 1 });
  });
  it('non duplica con due giri sovrapposti', async () => {
    await accoda(ID, ORA);
    await Promise.all([invia(ORA), invia(ORA)]);
    expect(chiamate).toHaveLength(1);
  });
  it('invia anche i promemoria rimasti indietro', async () => {
    await accoda(ID, ORA);
    await invia(ORA + 45 * MINUTO);
    expect(chiamate).toHaveLength(1);
  });
  it('rispetta il massimo per giro e recupera gli altri nei minuti dopo', async () => {
    await modificaCoda(db, A, Array.from({ length: 12 }, (_, n): [string, number] => [idN(n), ORA]), [], ORA);
    for (const attesi of [PER_GIRO, 2 * PER_GIRO, 12, 12]) {
      await invia(ORA + MINUTO);
      expect(chiamate).toHaveLength(attesi);
    }
  });
  it('riprova dopo un errore temporaneo, al massimo 5 volte', async () => {
    await accoda(ID, ORA);
    for (let i = 0; i < 8; i++) await invia(ORA + i * MINUTO, 503);
    expect(chiamate).toHaveLength(5);
    expect(await ultimo()).toMatchObject({ stato: 'errore', tentativi: 5, http: 503 });
  });
  it('recupera un invio interrotto a metà', async () => {
    await accoda(ID, ORA);
    await db.prepare("UPDATE coda SET stato = 'in_invio', preso_alle = ?, tentativi = 1").bind(ORA).run();
    await invia(ORA + MINUTO);
    expect(chiamate).toHaveLength(0);
    await invia(ORA + 2 * MINUTO);
    expect(chiamate).toHaveLength(1);
  });
  it('non riprova un rifiuto definitivo e ne conserva il motivo', async () => {
    await accoda(ID, ORA);
    await invia(ORA, 403, '{"reason":"BadJwtToken"}');
    expect(await ultimo()).toMatchObject({ stato: 'errore', http: 403, motivo: '{"reason":"BadJwtToken"}' });
  });
  it('distingue un problema di rete da chiavi sbagliate', async () => {
    await accoda(ID, ORA);
    await inviaScaduti(db, chiave, ORA, (async () => { throw new Error('connessione persa'); }) as unknown as typeof fetch);
    expect((await db.prepare('SELECT stato, motivo FROM coda').first())).toEqual({ stato: 'in_coda', motivo: 'rete: connessione persa' });
    await registraTelefono(db, A, { ...telefono.iscrizione, p256dh: 'AAAA' }, ORA);
    await invia(ORA + MINUTO);
    expect(chiamate).toHaveLength(0);
    expect(await ultimo()).toMatchObject({ stato: 'errore', motivo: expect.stringMatching(/^preparazione: /) });
  });
});

describe('più telefoni', () => {
  beforeEach(() => registraTelefono(db, B, secondo.iscrizione, ORA));
  it('ognuno riceve solo i propri avvisi, cifrati per lui e firmati per il suo servizio', async () => {
    await accoda(idN(1), ORA, A);
    await accoda(idN(2), ORA, B);
    await invia(ORA);
    for (const [t, id, origine] of [[telefono, idN(1), 'https://web.push.apple.com'], [secondo, idN(2), 'https://fcm.googleapis.com']] as const) {
      const { init } = chiamate.find((c) => c.url === t.iscrizione.endpoint)!;
      expect(JSON.parse(await decifra(init.body as ArrayBuffer, t))).toEqual({ id, previsto: ORA });
      expect((await verificaFirma(new Headers(init.headers).get('authorization')!, chiave)).aud).toBe(origine);
    }
    expect(chiamate).toHaveLength(2);
  });
  it('non può leggere né togliere gli avvisi dell’altro', async () => {
    await accoda(ID, ORA + MINUTO, A);
    await modificaCoda(db, B, [], [ID], ORA);
    expect((await statoCoda(db, A)).inCoda).toEqual([ID]);
    expect((await statoCoda(db, B)).inCoda).toEqual([]);
  });
  it('se un’iscrizione scade si ferma solo quel telefono', async () => {
    await modificaCoda(db, A, [[idN(1), ORA], [idN(3), ORA + MINUTO]], [], ORA);
    await accoda(idN(2), ORA + MINUTO, B);
    await invia(ORA, (url) => (url.includes('apple') ? 410 : 201));
    expect([await iscritto(db, A), await iscritto(db, B)]).toEqual([false, true]);
    expect(await ultimo(A)).toMatchObject({ stato: 'errore', http: 410 });
    await invia(ORA + MINUTO);
    expect(chiamate.map((c) => c.url)).toEqual([telefono.iscrizione.endpoint, secondo.iscrizione.endpoint]);
  });
  it('alla riattivazione non arrivano avvisi vecchi', async () => {
    await modificaCoda(db, A, [[idN(1), ORA], [idN(2), ORA + 3 * 60 * MINUTO]], [], ORA);
    await db.prepare('DELETE FROM telefoni WHERE id = ?').bind(A).run();
    await registraTelefono(db, A, telefono.iscrizione, ORA + 2 * 60 * MINUTO);
    expect((await statoCoda(db, A)).inCoda).toEqual([idN(2)]);
  });
  it('un telefono che cambia identificativo non lascia avvisi doppi', async () => {
    await accoda(ID, ORA + MINUTO, A);
    await registraTelefono(db, 'telefono-C-0000000000C', telefono.iscrizione, ORA);
    expect(await iscritto(db, A)).toBe(false);
    expect((await statoCoda(db, A)).inCoda).toEqual([]);
  });
});

describe('modifiche', () => {
  it('aggiunge e toglie insieme, e ripeterle non cambia nulla', async () => {
    await accoda(idN(1), ORA + MINUTO);
    for (let i = 0; i < 2; i++) await modificaCoda(db, A, [[idN(2), ORA + MINUTO]], [idN(1)], ORA);
    expect((await statoCoda(db, A)).inCoda).toEqual([idN(2)]);
  });
  it('regge un elenco lungo', async () => {
    await modificaCoda(db, A, Array.from({ length: 500 }, (_, n): [string, number] => [idN(n), ORA + MINUTO]), [], ORA);
    expect((await statoCoda(db, A)).inCoda).toHaveLength(500);
  });
  it('cancella dopo 7 giorni gli avvisi già inviati, non quelli in coda', async () => {
    await modificaCoda(db, A, [[idN(1), ORA], [idN(2), ORA + 20 * GIORNO]], [], ORA);
    await invia(ORA);
    await modificaCoda(db, A, [], [], ORA + 8 * GIORNO);
    expect(await statoCoda(db, A)).toMatchObject({ inCoda: [idN(2)], registro: [] });
  });
});

it('le tabelle della fase 1 restano intatte', async () => {
  await db.batch([db.prepare('CREATE TABLE promemoria (id TEXT, formato TEXT)'), db.prepare("INSERT INTO promemoria VALUES ('x', 'A')")]);
  await accoda(ID, ORA);
  await invia(ORA);
  expect((await db.prepare('SELECT * FROM promemoria').all()).results).toEqual([{ id: 'x', formato: 'A' }]);
});

it('il messaggio ha le intestazioni richieste e una firma che dura meno di 24 ore', async () => {
  await accoda(ID, ORA);
  await invia(ORA);
  const intestazioni = new Headers(chiamate[0]!.init.headers);
  expect(intestazioni.get('content-encoding')).toBe('aes128gcm');
  expect(intestazioni.get('urgency')).toBe('high');
  // Con più di quattro etichette diverse Google può scartare gli avvisi di un telefono spento.
  expect(intestazioni.has('topic')).toBe(false);
  const jwt = await verificaFirma(intestazioni.get('authorization')!, chiave);
  expect(jwt.sub).toBe('https://armadietto.example');
  expect(jwt.exp).toBeLessThanOrEqual(Date.now() / 1000 + 24 * 3600);
  expect(jwt.exp).toBeGreaterThan(Date.now() / 1000);
});
