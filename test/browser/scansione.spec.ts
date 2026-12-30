import { gzipSync } from 'node:zlib';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { comeFile, DATA_MATRIX, disegna, disegnaPuntini } from '../scansione/immagini';

const ADESSO = new Date('2026-12-25T12:00:00+01:00');
/** Elenco finto: stesso formato di quello vero, con dati inventati. */
const ELENCO = gzipSync([
  '012345676\tMEDICINALE X\t10 MG COMPRESSE - 30 COMPRESSE\tCompressa\tPRINCIPIO A',
  '012345688\tMEDICINALE X\t20 MG COMPRESSE - 30 COMPRESSE\tCompressa\tPRINCIPIO A',
].join('\n'));

test.describe.configure({ mode: 'parallel' });

test.beforeEach(async ({ page, context }) => {
  await context.route('**/assets/aifa-*.bin', (r) => r.fulfill({ body: ELENCO, contentType: 'application/octet-stream' }));
  await page.clock.install({ time: ADESSO });
});

const premi = (page: Page, nome: string) => page.getByRole('button', { name: nome, exact: true }).click();
const foto = async (immagine: Blob) => ({ name: 'codice.png', mimeType: 'image/png', buffer: Buffer.from(await immagine.arrayBuffer()) });

/** Una fotocamera che inquadra l'immagine data. Senza immagine, il permesso è negato. Con `fuoco`, l'immagine è nitida solo a quella distanza. */
async function fotocamera(context: BrowserContext, immagine?: Blob, fuoco?: number) {
  const dati = immagine && Buffer.from(await immagine.arrayBuffer()).toString('base64');
  await context.addInitScript(({ png, fuoco }) => {
    const conta = window as unknown as { accese: number };
    conta.accese = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      if (!png) throw new DOMException('negato', 'NotAllowedError');
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const tela = document.createElement('canvas');
      [tela.width, tela.height] = [1280, 720];
      const disegno = tela.getContext('2d')!;
      let distanza: number | undefined;
      const dipingi = () => {
        disegno.fillStyle = '#fff';
        disegno.fillRect(0, 0, 1280, 720);
        if (distanza === fuoco) disegno.drawImage(img, 640 - img.width / 2, 360 - img.height / 2);
      };
      dipingi();
      const orologio = setInterval(dipingi, 50);
      const flusso = tela.captureStream(20);
      const traccia = flusso.getVideoTracks()[0]!;
      const ferma = traccia.stop.bind(traccia);
      if (fuoco) {
        traccia.getCapabilities = () => ({ focusMode: ['manual', 'continuous'], focusDistance: { min: 0.12, max: 5 } }) as MediaTrackCapabilities;
        traccia.applyConstraints = async (c) => { distanza = (c?.advanced as { focusDistance?: number }[]).find((x) => x.focusDistance)?.focusDistance; };
      }
      conta.accese++;
      traccia.stop = () => { clearInterval(orologio); conta.accese--; ferma(); };
      return flusso;
    };
  }, { png: dati, fuoco });
}
const accese = (page: Page) => page.evaluate(() => (window as unknown as { accese: number }).accese);

async function daFoto(page: Page, immagine: Blob) {
  await page.getByLabel('Fotografa il codice').setInputFiles(await foto(immagine));
}
const confezioni = (page: Page) => page.getByText(/^Scade il/);

test('inquadra il codice quadrato, controlla e salva', async ({ page, context }) => {
  await fotocamera(context, await disegna('DataMatrix', DATA_MATRIX, 'gs1'));
  const fuori: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:8799') && !/^(data|blob):/.test(r.url())) fuori.push(r.url()); });
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await expect(page.getByRole('heading', { name: 'Controlla e salva' })).toBeVisible();
  expect(await accese(page)).toBe(0);
  await expect(page.getByText('10 MG COMPRESSE - 30 COMPRESSE')).toBeVisible();
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X');
  await expect(page.getByLabel('Categoria')).toHaveValue('farmaco');
  await expect(page.getByLabel('Principio attivo (facoltativo)')).toHaveValue('PRINCIPIO A');
  await expect(page.getByLabel('Scadenza (giorno)')).toHaveValue('2028-03-31');
  await expect(page.getByLabel('Lotto (facoltativo)')).toHaveValue('AB12');
  // Quantità e unità non si ricavano mai dalla descrizione.
  await expect(page.getByLabel('Unità', { exact: true })).toHaveValue('');
  await expect(page.getByLabel(/^Quantità/)).toHaveValue('');
  await page.getByLabel('Unità', { exact: true }).selectOption('compresse');
  await page.getByLabel(/^Quantità/).fill('30');
  await page.getByLabel('Nome', { exact: true }).fill('Medicinale X 10');
  await page.getByRole('button', { name: 'Salva', exact: true }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(page.getByRole('heading', { name: 'Medicinale X 10' })).toBeVisible();
  await expect(confezioni(page)).toHaveCount(1);
  await expect(page.getByText('Lotto AB12')).toBeVisible();
  expect(fuori).toEqual([]);
});

test('annullare, chiudere e scrivere a mano non salvano nulla', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await expect(page.getByText(/fotocamera non è permessa/)).toBeVisible();
  await daFoto(page, await disegna('EAN13', '801234567890'));
  await expect(page.getByText(/non contiene dati del medicinale/)).toBeVisible();
  await daFoto(page, await disegna('DataMatrix', DATA_MATRIX, 'gs1'));
  await premi(page, 'Annulla');
  await premi(page, 'Scansiona');
  await premi(page, 'Chiudi');
  await expect(page.getByRole('heading', { name: 'Inventario' })).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await premi(page, 'Scansiona');
  await premi(page, 'Scrivi a mano');
  await expect(page.getByRole('heading', { name: 'Nuovo medicinale' })).toBeVisible();
});

test('riconosce il medicinale già presente e non confonde un altro dosaggio', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  // Il bollino non contiene la scadenza: resta obbligatoria.
  await daFoto(page, await disegna('Code32', '01234567'));
  await page.getByLabel('Unità', { exact: true }).selectOption('compresse');
  await page.getByLabel(/^Quantità/).fill('30');
  await expect(page.getByLabel('Scadenza (mese e anno)')).toHaveValue('');
  await page.getByLabel('Scadenza (mese e anno)').fill('2026-11');
  await expect(page.getByText('! Questa confezione è scaduta il 30/11/2026.')).toBeVisible();
  await premi(page, 'Salva');
  await expect(confezioni(page)).toHaveCount(1);

  // Stesso codice: propone di aggiungere una confezione.
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await daFoto(page, await disegna('DataMatrix', DATA_MATRIX, 'gs1'));
  await expect(page.getByLabel('Aggiungi a').locator('option:checked')).toContainText('MEDICINALE X (10 MG');
  await expect(page.getByText(/^Già nel tuo inventario: MEDICINALE X, 1 confezione/)).toBeVisible();
  await expect(page.getByText(/stesso lotto/)).toHaveCount(0);
  await expect(page.getByLabel('Nome', { exact: true })).toHaveCount(0);
  await page.getByLabel('Quantità (compresse)').fill('30');
  await premi(page, 'Salva');
  await expect(confezioni(page)).toHaveCount(2);

  // Stesso nome, altro dosaggio: nessuna scelta al posto dell'utente.
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await daFoto(page, await disegna('Code32', '01234568'));
  await expect(page.getByLabel('Aggiungi a')).toHaveValue('');
  await expect(page.getByLabel(/^Quantità/)).toHaveCount(0);
  await page.getByLabel('Aggiungi a').selectOption({ index: 2 });
  await expect(page.getByText(/! Il codice letto è diverso/)).toBeVisible();
  await page.getByLabel('Aggiungi a').selectOption('nuovo');
  await expect(page.getByLabel('Note (facoltative)')).toHaveValue('20 MG COMPRESSE - 30 COMPRESSE');
});

test('dal dettaglio aggiunge la confezione a quel medicinale e, se confermato, ne ricorda il codice', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/medicinale/nuovo');
  await page.getByLabel('Nome', { exact: true }).fill('Scritto a mano');
  await page.getByLabel('Categoria').selectOption('farmaco');
  await page.getByLabel('Unità', { exact: true }).selectOption('compresse');
  await premi(page, 'Salva medicinale');
  for (const n of [1, 2]) {
    await premi(page, 'Scansiona confezione');
    await daFoto(page, await disegna('DataMatrix', DATA_MATRIX, 'gs1'));
    await expect(page.getByLabel('Aggiungi a').locator('option:checked')).toHaveText('Scritto a mano');
    const ricorda = page.getByLabel(/ricorda il codice/);
    if (n === 1) await ricorda.check();
    else await expect(ricorda).toHaveCount(0);
    await page.getByLabel('Quantità (compresse)').fill('10');
    await premi(page, 'Salva');
    await expect(confezioni(page)).toHaveCount(n);
  }
});

test('un codice fuori elenco conserva scadenza e lotto e lascia scrivere il nome', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await daFoto(page, await disegna('DataMatrix', '(17)280200(10)Z9', 'gs1'));
  await expect(page.getByText(/non contiene il nome/)).toBeVisible();
  await expect(page.getByLabel('Scadenza (giorno)')).toHaveValue('2028-02-29');
  await expect(page.getByLabel('Lotto (facoltativo)')).toHaveValue('Z9');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Categoria')).toHaveValue('');
});

test('senza rete funziona solo dopo la prima volta', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await premi(page, 'Scansiona');
  await expect(page.getByText(/Per la prima scansione serve la rete/)).toBeVisible();
  await premi(page, 'Chiudi');

  await context.setOffline(false);
  await premi(page, 'Scansiona');
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('armadietto-pesanti')).keys()).length)).toBe(2);
  await context.setOffline(true);
  await page.reload();
  await premi(page, 'Scansiona');
  await daFoto(page, await disegna('DataMatrix', DATA_MATRIX, 'gs1'));
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X');
});

test('senza codice AIC riconosce la stessa scatola da lotto e scadenza', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  const codice = await disegna('DataMatrix', '(01)08012345678901(17)280331(10)AB12(21)XYZ9', 'gs1');
  await premi(page, 'Scansiona');
  await daFoto(page, codice);
  await page.getByLabel('Nome', { exact: true }).fill('Scritto a mano');
  await page.getByLabel('Categoria').selectOption('farmaco');
  await page.getByLabel('Unità', { exact: true }).selectOption('compresse');
  await page.getByLabel(/^Quantità/).fill('10');
  await premi(page, 'Salva');
  await expect(confezioni(page)).toHaveCount(1);

  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await daFoto(page, codice);
  await expect(page.getByText(/Hai già una confezione di Scritto a mano con lo stesso lotto e la stessa scadenza/)).toBeVisible();
  // Il lotto non è una prova certa: la scelta resta all'utente.
  await expect(page.getByLabel('Aggiungi a')).toHaveValue('');
  await premi(page, 'Annulla');
  await page.getByRole('link', { name: 'Scritto a mano' }).click();
  await expect(confezioni(page)).toHaveCount(1);
});

test('con la fotocamera accesa la foto si scatta senza uscire dall’app', async ({ page, context }) => {
  await fotocamera(context, await disegna('EAN13', '801234567890'));
  const scatto = Buffer.from(await (await disegna('DataMatrix', DATA_MATRIX, 'gs1')).arrayBuffer()).toString('base64');
  await context.addInitScript((png) => {
    let volte = 0;
    ImageCapture.prototype.takePhoto = async () => {
      if (volte++ === 0) throw new DOMException('occupata', 'UnknownError');
      return new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' });
    };
  }, scatto);
  await page.goto('/#/inventario');
  // Alla prima il telefono non scatta: resta la sua fotocamera.
  await premi(page, 'Scansiona');
  await premi(page, 'Fotografa il codice');
  await expect(page.getByText(/La foto non riesce/)).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(1);
  // Rinunciare alla foto non chiude la scansione.
  await page.locator('input[type=file]').dispatchEvent('cancel', { bubbles: true });
  await expect(page.getByRole('dialog')).toBeVisible();
  await premi(page, 'Chiudi');
  await premi(page, 'Scansiona');
  await expect(page.getByRole('button', { name: 'Fotografa il codice' })).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await premi(page, 'Fotografa il codice');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X');
  expect(await accese(page)).toBe(0);
});

// A questa misura il codice si legge solo rimpicciolendolo.
test('legge un codice a puntini staccati, inquadrato', async ({ page, context }) => {
  await fotocamera(context, comeFile(await disegnaPuntini(DATA_MATRIX, 10)));
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X');
});

test('legge un codice a puntini staccati, fotografato', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await daFoto(page, comeFile(await disegnaPuntini(DATA_MATRIX, 10)));
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X');
});

test('se la fotocamera non mette a fuoco prova da sola altre distanze', async ({ page, context }) => {
  await fotocamera(context, await disegna('DataMatrix', DATA_MATRIX, 'gs1'), 0.17);
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X', { timeout: 15_000 });
  expect(await accese(page)).toBe(0);
});

test('dopo una foto non riuscita si può scegliere una foto già fatta', async ({ page, context }) => {
  await fotocamera(context, await disegna('EAN13', '801234567890'), 99);
  await context.addInitScript(() => {
    ImageCapture.prototype.takePhoto = () => new Promise((fatto) => {
      const tela = document.createElement('canvas');
      tela.getContext('2d')!.fillRect(0, 0, 10, 10);
      tela.toBlob((b) => fatto(b!));
    });
  });
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await expect(page.getByLabel('Scegli una foto già fatta')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fotografa il codice' }).click();
  await expect(page.getByText(/Nessun codice leggibile/)).toBeVisible();
  await expect(page.getByText(/^Dati tecnici: /)).toContainText('foto 300×150');
  await page.getByLabel('Scegli una foto già fatta').setInputFiles(await foto(await disegna('DataMatrix', DATA_MATRIX, 'gs1')));
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X');
});

/** Righe di testo stampate su cartone, da mettere davanti alla fotocamera. */
async function scritta(page: Page, ...righe: string[]): Promise<Blob> {
  const png = await page.evaluate((righe) => {
    const tela = document.createElement('canvas');
    [tela.width, tela.height] = [700, 230];
    const d = tela.getContext('2d')!;
    d.fillStyle = '#e4e2da';
    d.fillRect(0, 0, 700, 230);
    d.fillStyle = '#222';
    d.font = '52px Arial, sans-serif';
    righe.forEach((r, i) => d.fillText(r, 60, 95 + i * 80));
    return tela.toDataURL().split(',')[1]!;
  }, righe);
  return new Blob([Buffer.from(png, 'base64')], { type: 'image/png' });
}
const LENTO = { timeout: 15_000 };

test('fotografa la scadenza, poi si controlla e si salva', async ({ page, context }) => {
  await fotocamera(context, await scritta(page, 'Lotto AB1234', 'Scad. 03/2028'));
  const problemi: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:8799') && !/^(data|blob):/.test(r.url())) problemi.push(r.url()); });
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) problemi.push(m.text()); });
  await page.goto('/#/medicinale/nuovo');
  await page.getByLabel('Nome', { exact: true }).fill('Scritto a mano');
  await page.getByLabel('Categoria').selectOption('farmaco');
  await page.getByLabel('Unità', { exact: true }).selectOption('compresse');
  await premi(page, 'Salva medicinale');
  await premi(page, 'Aggiungi confezione');
  await premi(page, 'Fotografa la scadenza');
  await expect(page.getByRole('button', { name: 'Leggi', exact: true })).toBeEnabled(LENTO);
  await premi(page, 'Leggi');
  await expect(page.getByLabel('Scadenza (mese e anno)')).toHaveValue('2028-03', LENTO);
  await expect(page.getByText('Letto dalla foto: controlla.')).toBeVisible();
  expect(await accese(page)).toBe(0);
  await expect(confezioni(page)).toHaveCount(0);
  // Una correzione a mano toglie la nota.
  await page.getByLabel('Scadenza (mese e anno)').fill('2028-04');
  await expect(page.getByText('Letto dalla foto: controlla.')).toHaveCount(0);
  await page.getByLabel(/^Quantità/).fill('10');
  await page.getByRole('button', { name: /^Salva/ }).last().click();
  await expect(page.getByText(/^Scade il 30\/04\/2028/)).toBeVisible();
  expect(problemi).toEqual([]);
});

test('con due date, o con una già passata, sceglie l’utente', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await daFoto(page, await disegna('Code32', '01234567'));
  await premi(page, 'Fotografa la scadenza');
  const campo = page.getByLabel('Fotografa la scritta');
  await expect(campo).toBeEnabled(LENTO);
  await campo.setInputFiles(await foto(await scritta(page, 'Prod. 05/2025', 'Scad. 31/05/2028')));
  await expect(page.getByRole('button', { name: '05/2025, già passata' })).toBeVisible(LENTO);
  await expect(page.getByLabel(/^Scadenza \(/)).toHaveValue('');
  // Rinunciare a un'altra foto non chiude la finestra.
  await campo.dispatchEvent('cancel', { bubbles: true });
  await premi(page, '31/05/2028');
  await expect(page.getByLabel('Scadenza (giorno)')).toHaveValue('2028-05-31');
  await expect(page.getByText('Letto dalla foto: controlla.')).toBeVisible();
});

test('una foto senza date non compila nulla', async ({ page, context }) => {
  await fotocamera(context);
  await page.goto('/#/inventario');
  await premi(page, 'Scansiona');
  await daFoto(page, await disegna('Code32', '01234567'));
  await premi(page, 'Fotografa la scadenza');
  await expect(page.getByLabel('Fotografa la scritta')).toBeEnabled(LENTO);
  await page.getByLabel('Fotografa la scritta').setInputFiles(await foto(await scritta(page, 'Lotto AB1234')));
  await expect(page.getByText(/Non trovo una data leggibile/)).toBeVisible(LENTO);
  await page.getByRole('dialog').getByRole('button', { name: 'Scrivi a mano' }).click();
  await expect(page.getByLabel(/^Scadenza \(/)).toHaveValue('');
});

test('fotografa il nome e propone quelli dell’elenco, o il testo letto', async ({ page, context }) => {
  await fotocamera(context, await scritta(page, 'Medicinale X', '10 mg compresse'));
  await page.goto('/#/medicinale/nuovo');
  await premi(page, 'Fotografa il nome');
  await expect(page.getByRole('button', { name: 'Leggi', exact: true })).toBeEnabled(LENTO);
  await premi(page, 'Leggi');
  await expect(page.getByRole('button', { name: /^Usa il testo letto: / })).toBeVisible(LENTO);
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('');
  await premi(page, 'MEDICINALE X');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('MEDICINALE X');
  await expect(page.getByLabel('Unità', { exact: true })).toHaveValue('');
});

test('la lettura delle scritte funziona senza rete, dopo la prima volta', async ({ page, context }) => {
  await fotocamera(context, await scritta(page, 'Lotto AB1234', 'Scad. 03/2028'));
  await page.goto('/#/inventario');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await page.goto('/#/medicinale/nuovo');
  await context.setOffline(true);
  await premi(page, 'Fotografa il nome');
  await expect(page.getByText(/Per la prima lettura serve la rete/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Scrivi a mano' }).click();
  await context.setOffline(false);
  await premi(page, 'Fotografa il nome');
  await expect(page.getByRole('button', { name: 'Leggi', exact: true })).toBeEnabled(LENTO);
  await context.setOffline(true);
  await page.reload();
  await premi(page, 'Fotografa il nome');
  await expect(page.getByRole('button', { name: 'Leggi', exact: true })).toBeEnabled(LENTO);
  await premi(page, 'Leggi');
  await expect(page.getByRole('button', { name: /^Usa il testo letto: / })).toBeVisible(LENTO);
});
