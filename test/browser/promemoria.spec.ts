import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const CODICE = 'codice-solo-per-i-test';
const ORIGINE = 'http://localhost:8799';
const TELEFONO = 'T'.repeat(22);
const api = { Authorization: `Bearer ${CODICE}`, 'X-Telefono': TELEFONO };
const MINUTO = 60_000;

test.describe.configure({ mode: 'parallel' });

/** Il browser di prova non può iscriversi ad Apple o Google: si simula solo l'iscrizione, una diversa per prova. */
async function simulaIscrizione(contesto: BrowserContext): Promise<void> {
  // Segnare una dose con molto anticipo chiede conferma.
  contesto.on('dialog', (d) => void d.accept());
  await contesto.grantPermissions(['notifications']);
  await contesto.addInitScript((endpoint) => {
    let attuale: unknown = null;
    PushManager.prototype.getSubscription = async () => attuale as PushSubscription | null;
    PushManager.prototype.subscribe = async (opzioni) => {
      const testo = (opzioni!.applicationServerKey as string).replaceAll('-', '+').replaceAll('_', '/');
      const chiave = Uint8Array.from(atob(testo), (c) => c.charCodeAt(0));
      attuale = {
        endpoint,
        options: { applicationServerKey: chiave.buffer },
        toJSON: () => ({ endpoint, keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) } }),
      };
      return attuale as PushSubscription;
    };
  }, `https://web.push.apple.com/${crypto.randomUUID()}`);
}

/** Dati di partenza scritti con la versione 1 dell'archivio, come su un telefono già in uso. */
async function preparaDati(page: Page, orari: number[], codiceVecchio = false): Promise<void> {
  await page.goto('/chiavi');
  await page.evaluate(
    async ({ orari, codice }) => {
      const apri = (nome: string, crea: (db: IDBDatabase) => void) =>
        new Promise<IDBDatabase>((si, no) => {
          const r = indexedDB.open(nome, 1);
          r.onupgradeneeded = () => crea(r.result);
          r.onsuccess = () => si(r.result);
          r.onerror = () => no(r.error);
        });
      const archivi = ['profili', 'medicinali', 'confezioni', 'terapie', 'dosi'];
      const db = await apri('armadietto', (d) => {
        for (const a of archivi) d.createObjectStore(a, { keyPath: 'id' });
        d.createObjectStore('impostazioni');
      });
      const tx = db.transaction(archivi, 'readwrite');
      tx.objectStore('profili').put({ id: 'p', nome: 'Persona A', tipo: 'persona', colore: '#336699' });
      tx.objectStore('medicinali').put({ id: 'm', nome: 'Medicinale X', principio: '', scopo: '', categoria: 'farmaco', note: '', forma: '', unita: 'compresse', contaScorta: true, aic: '', soglia: null, archiviato: false });
      tx.objectStore('confezioni').put({ id: 'c', medicinale: 'm', scadenza: '2029-12-31', residua: 900_000, lotto: '', aperta: null, rimossa: false });
      orari.forEach((prima, i) =>
        tx.objectStore('terapie').put({ id: `t${i}`, serie: `t${i}`, profilo: 'p', medicinale: 'm', dose: 1000, frequenza: { tipo: 'ore', ore: 720, prima, conta: 'previsto' }, da: prima, a: prima + 1 }),
      );
      await new Promise((si) => (tx.oncomplete = si));
      db.close();
      if (codice) {
        const vecchio = await apri('armadietto-prova', (d) => d.createObjectStore('impostazioni'));
        const t = vecchio.transaction('impostazioni', 'readwrite');
        t.objectStore('impostazioni').put(codice, 'codice');
        await new Promise((si) => (t.oncomplete = si));
        vecchio.close();
      }
    },
    { orari, codice: codiceVecchio ? CODICE : null },
  );
}

const tra = (minuti: number) => Math.ceil(Date.now() / MINUTO) * MINUTO + minuti * MINUTO;

interface Riga { id: string; tipo: string; quando: number; dose: string; inviato: boolean }
const righe = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Riga[]>((si) => {
        const r = indexedDB.open('armadietto');
        r.onsuccess = () => {
          const lettura = r.result.transaction('promemoria').objectStore('promemoria').getAll();
          lettura.onsuccess = () => { r.result.close(); si(lettura.result as Riga[]); };
        };
      }),
  );
const inCoda = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((si) => {
        const r = indexedDB.open('armadietto');
        r.onsuccess = () => {
          const s = r.result.transaction('impostazioni').objectStore('impostazioni');
          const codice = s.get('codice');
          const telefono = s.get('telefono');
          telefono.onsuccess = async () => {
            r.result.close();
            const risposta = await fetch('/api/stato', { headers: { Authorization: `Bearer ${codice.result}`, 'X-Telefono': telefono.result as string } });
            si(((await risposta.json()) as { inCoda: string[] }).inCoda);
          };
        };
      }),
  );

async function consegna(page: Page, contesto: BrowserContext) {
  const cdp = await contesto.newCDPSession(page);
  const registrazione = new Promise<string>((si) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && si(e.registrations[0].registrationId)),
  );
  await cdp.send('ServiceWorker.enable');
  const registrationId = await registrazione;
  return (data: string) => cdp.send('ServiceWorker.deliverPushMessage', { origin: ORIGINE, registrationId, data });
}
const notifiche = (page: Page) =>
  page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title} | ${n.body}`));
const attivi = (page: Page) => expect(page.getByText(/Promemoria attivi fino al/)).toBeVisible();

test('il server rifiuta codici sbagliati e dati non validi', async ({ request }) => {
  for (const [metodo, percorso] of [['GET', '/api/stato'], ['PUT', '/api/telefono'], ['POST', '/api/coda']] as const) {
    expect((await request.fetch(percorso, { method: metodo })).status()).toBe(401);
  }
  const chiavi = { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) };
  const stato = async (metodo: 'put' | 'post', percorso: string, data: unknown) => (await request[metodo](percorso, { headers: api, data })).status();
  expect(await stato('put', '/api/telefono', { endpoint: 'https://example.com/', keys: chiavi })).toBe(400);
  const id = 'B'.repeat(22);
  for (const corpo of [{}, { aggiungi: [[id, 60_000]], togli: [] }, { aggiungi: [["'; DROP", tra(5)]], togli: [] }, { aggiungi: [], togli: [1] }]) {
    expect(await stato('post', '/api/coda', corpo)).toBe(400);
  }
  expect(await stato('post', '/api/coda', { aggiungi: [[id, tra(5)]], togli: [] })).toBe(409);
  expect((await request.get('/api/stato', { headers: { Authorization: api.Authorization } })).status()).toBe(400);
});

test('dal codice all’attivazione, con una prova', async ({ page, context }) => {
  await page.goto('/#/oggi');
  await expect(page.getByText(/! Promemoria non attivi su questo telefono/)).toBeVisible();
  await page.getByRole('link', { name: 'Vai a Notifiche' }).click();
  await page.getByLabel(/Codice di accesso/).fill('codice-sbagliato-123');
  await page.getByRole('button', { name: 'Entra' }).click();
  await expect(page.getByText('Il codice di accesso non è corretto.')).toBeVisible();
  await simulaIscrizione(context);
  await page.reload();
  await page.getByLabel(/Codice di accesso/).fill(CODICE);
  await page.getByRole('button', { name: 'Entra' }).click();
  await attivi(page);
  await page.getByRole('button', { name: 'Prova tra 2 minuti' }).click();
  await expect(page.getByText(/Prova programmata alle/)).toBeVisible();
  const [prova] = await righe(page);
  expect(prova!.tipo).toBe('prova');
  await (await consegna(page, context))(JSON.stringify({ id: prova!.id, previsto: prova!.quando }));
  await expect.poll(() => notifiche(page)).toContainEqual(expect.stringContaining('testo letto dal telefono'));
});

test('aggiorna i dati esistenti, riusa il codice e tiene la coda uguale alle dosi', async ({ page, context }) => {
  await simulaIscrizione(context);
  const inviati: string[] = [];
  page.on('request', (r) => inviati.push(`${r.url()} ${r.postData() ?? ''}`));
  await preparaDati(page, [tra(60)], true);
  await page.goto('/#/oggi');
  await attivi(page);
  await expect(page.getByRole('link', { name: 'Medicinale X' }).or(page.getByText('Medicinale X')).first()).toBeVisible();

  const prime = await righe(page);
  expect(prime.map((r) => [r.tipo, r.inviato])).toEqual(expect.arrayContaining([['dose', true], ['secondo', true]]));
  expect(prime).toHaveLength(4);
  expect((await inCoda(page)).sort()).toEqual(prime.map((r) => r.id).sort());

  await page.getByRole('button', { name: 'Presa', exact: true }).click();
  await expect.poll(() => inCoda(page)).toEqual([]);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect.poll(async () => (await inCoda(page)).length).toBe(4);
  expect(inviati.join()).not.toMatch(/Persona|Medicinale|compress/);
});

test('una dose segnata senza rete si allinea al ritorno', async ({ page, context }) => {
  await simulaIscrizione(context);
  await preparaDati(page, [tra(60)], true);
  await page.goto('/#/oggi');
  await attivi(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Presa', exact: true }).click();
  await expect(page.getByText(/! Promemoria non aggiornati/)).toBeVisible();
  await context.setOffline(false);
  await attivi(page);
  expect(await inCoda(page)).toEqual([]);
});

test('il testo dell’avviso segue lo stato della dose', async ({ page, context }) => {
  await simulaIscrizione(context);
  await preparaDati(page, [tra(60), tra(61)], true);
  await page.goto('/#/oggi');
  await attivi(page);
  const invia = await consegna(page, context);
  const tutte = await righe(page);
  const di = (dose: string, tipo: string) => tutte.find((r) => r.dose.startsWith(dose) && r.tipo === tipo)!;
  const manda = (r: Riga) => invia(JSON.stringify({ id: r.id, previsto: r.quando }));

  await manda(di('t0', 'dose'));
  await expect.poll(() => notifiche(page)).toEqual([expect.stringMatching(/^Persona A · .*\d\d:\d\d \| Medicinale X, 1 compressa$/)]);
  await manda(di('t0', 'secondo'));
  await expect.poll(() => notifiche(page)).toEqual([expect.stringContaining('Non ancora segnata')]);
  // Segnando la dose la notifica sparisce; se ne arriva un'altra, non dice di prenderla.
  await page.getByRole('button', { name: 'Presa', exact: true }).first().click();
  await expect.poll(() => notifiche(page)).toEqual([]);
  await manda(di('t0', 'secondo')).catch(() => undefined);
  await expect.poll(async () => (await notifiche(page)).length).toBe(1);
  expect((await notifiche(page))[0]).not.toContain('1 compressa');
  await invia('contenuto illeggibile');
  await expect.poll(() => notifiche(page)).toContain("Armadietto | Promemoria. Apri l'app.");
});

test('genera chiavi valide senza inviarle, anche senza rete', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await page.goto('/chiavi');
  const inviati: string[] = [];
  page.on('request', (r) => r.url().endsWith('/icona-192.png') || inviati.push(r.url()));
  await page.getByRole('button', { name: 'Genera' }).click();
  await expect(page.getByLabel(/^CODICE_ACCESSO/)).toHaveValue(/^.{24}$/);
  const chiave = JSON.parse(await page.getByLabel('CHIAVE_PUSH', { exact: true }).inputValue()) as JsonWebKey;
  expect(chiave).toMatchObject({ kty: 'EC', crv: 'P-256' });
  expect(chiave.d).toHaveLength(43);
  expect(inviati).toEqual([]);
});
