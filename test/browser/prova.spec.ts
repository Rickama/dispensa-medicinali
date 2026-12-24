import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const CODICE = 'codice-solo-per-i-test';
const api = { Authorization: `Bearer ${CODICE}` };

/** Il browser di prova non può iscriversi al servizio Apple: si simula solo l'iscrizione. */
async function simulaIscrizione(contesto: BrowserContext): Promise<void> {
  await contesto.grantPermissions(['notifications']);
  await contesto.addInitScript(() => {
    let attuale: unknown = null;
    PushManager.prototype.getSubscription = async () => attuale as PushSubscription | null;
    PushManager.prototype.subscribe = async (opzioni) => {
      const testo = (opzioni!.applicationServerKey as string).replaceAll('-', '+').replaceAll('_', '/');
      const chiave = Uint8Array.from(atob(testo), (c) => c.charCodeAt(0));
      attuale = {
        options: { applicationServerKey: chiave.buffer },
        toJSON: () => ({
          endpoint: 'https://web.push.apple.com/prova',
          keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) },
        }),
      };
      return attuale as PushSubscription;
    };
  });
}

async function entra(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Lo stesso codice salvato in Cloudflare').fill(CODICE);
  await page.getByRole('button', { name: 'Entra' }).click();
  await expect(page.getByRole('heading', { name: 'Notifiche', exact: true })).toBeVisible();
}

test('senza codice giusto non si entra', async ({ page, request }) => {
  for (const [metodo, percorso] of [
    ['GET', '/api/stato'],
    ['PUT', '/api/iscrizione'],
    ['POST', '/api/promemoria'],
  ] as const) {
    expect((await request.fetch(percorso, { method: metodo })).status()).toBe(401);
  }
  await page.goto('/');
  await page.getByLabel('Lo stesso codice salvato in Cloudflare').fill('codice-sbagliato-123');
  await page.getByRole('button', { name: 'Entra' }).click();
  await expect(page.getByText('Il codice di accesso non è corretto.')).toBeVisible();
});

test('il server rifiuta dati non validi', async ({ request }) => {
  const iscrizione = { endpoint: 'https://example.com/', keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) } };
  expect((await request.put('/api/iscrizione', { headers: api, data: iscrizione })).status()).toBe(400);
  const id = 'B'.repeat(22);
  expect((await request.post('/api/promemoria', { headers: api, data: { id, previsto: 60_000, formato: 'A' } })).status()).toBe(400);
  expect((await request.post('/api/promemoria', { headers: api, data: { id: "'; DROP", previsto: 0 } })).status()).toBe(400);
});

test('attiva, programma, riceve la notifica con il testo locale', async ({ page, context }) => {
  await simulaIscrizione(context);
  const inviati: string[] = [];
  page.on('request', (r) => inviati.push(r.postData() ?? ''));
  await entra(page);
  await page.getByRole('button', { name: 'Attiva le notifiche' }).click();
  await expect(page.getByText('Notifiche attive su questo telefono.')).toBeVisible();
  await page.getByRole('button', { name: 'Tra 2 minuti' }).click();
  await expect(page.getByText(/Programmate: prova A/)).toBeVisible();
  await expect(page.locator('#registro li').first()).toContainText('In coda');
  expect(inviati.join()).not.toContain('Prova A');

  const { id, previsto } = JSON.parse(inviati.find((t) => t.includes('previsto'))!) as { id: string; previsto: number };
  const cdp = await context.newCDPSession(page);
  const registrazione = new Promise<string>((risolvi) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && risolvi(e.registrations[0].registrationId)),
  );
  await cdp.send('ServiceWorker.enable');
  const registrationId = await registrazione;
  const consegna = (data: string) =>
    cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:8799', registrationId, data });
  const notifiche = () =>
    page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.body));

  await consegna(JSON.stringify({ web_push: 8030, notification: { data: { id, previsto } } }));
  await expect.poll(notifiche).toContainEqual(expect.stringContaining('testo letto dal telefono'));
  await expect(page.locator('#registro li', { hasText: 'Prova A' }).first()).toContainText('Ricevuta alle');

  const classico = JSON.parse(inviati.find((t) => t.includes('"formato":"B"'))!) as { id: string; previsto: number };
  await consegna(JSON.stringify({ id: classico.id, previsto: classico.previsto }));
  await expect.poll(notifiche).toContainEqual(expect.stringMatching(/^Prova B .*testo letto dal telefono/));

  await consegna('contenuto illeggibile');
  await expect.poll(notifiche).toContain("Promemoria. Apri l'app. (Testo locale: senza identificativo)");
  await expect(page.locator('#diario li')).toHaveCount(3);
  await expect(page.locator('#diario')).toContainText('contenuto dati, testo locale trovato');
});

test('si apre senza rete e lo dice', async ({ page, context }) => {
  await entra(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Armadietto', exact: true })).toBeVisible();
  await expect(page.getByText(/Server non raggiungibile/)).toBeVisible();
});

test('genera chiavi valide senza inviarle', async ({ page }) => {
  const inviati: string[] = [];
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  page.on('request', (r) => inviati.push(r.url()));
  await page.getByText('Preparazione: genera le chiavi').click();
  await page.getByRole('button', { name: 'Genera' }).click();
  const chiave = JSON.parse(await page.getByLabel('CHIAVE_PUSH', { exact: true }).inputValue()) as JsonWebKey;
  expect(chiave).toMatchObject({ kty: 'EC', crv: 'P-256' });
  expect(chiave.d).toHaveLength(43);
  expect(await page.getByLabel(/^CODICE_ACCESSO/).inputValue()).toHaveLength(24);
  expect(inviati).toEqual([]);
});
