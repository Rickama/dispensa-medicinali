import { expect, type Page, test } from '@playwright/test';

/** Mezzogiorno del 25 dicembre 2026 in Italia. */
const ADESSO = new Date('2026-12-25T12:00:00+01:00');

test.describe.configure({ mode: 'parallel' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: ADESSO });
  await page.goto('/');
});

const premi = (page: Page, nome: string) => page.getByRole('button', { name: nome, exact: true }).click();
const sezione = (page: Page, nome: string) => page.getByRole('navigation').getByRole('link', { name: nome }).click();

async function creaProfilo(page: Page, nome = 'Persona A') {
  await page.goto('/#/profilo/nuovo');
  await page.getByLabel('Nome', { exact: true }).fill(nome);
  await page.getByLabel('Tipo').selectOption('persona');
  await premi(page, 'Salva profilo');
  await expect(page.getByRole('link', { name: nome })).toBeVisible();
}

async function creaMedicinale(page: Page, confezioni: [string, string][], conta = true) {
  await page.goto('/#/medicinale/nuovo');
  await page.getByLabel('Nome', { exact: true }).fill('Medicinale X');
  await page.getByLabel('Categoria').selectOption('farmaco');
  await page.getByLabel('Unità').selectOption('compresse');
  if (!conta) await page.getByLabel('Conta la scorta').uncheck();
  await premi(page, 'Salva medicinale');
  await expect(page.getByRole('button', { name: 'Aggiungi confezione' })).toBeVisible();
  for (const [mese, quantita] of confezioni) {
    await premi(page, 'Aggiungi confezione');
    await page.getByLabel('Scadenza (mese e anno)').fill(mese);
    if (conta) await page.getByLabel('Quantità (compresse)').fill(quantita);
    await premi(page, 'Salva confezione');
    await expect(page.getByRole('button', { name: 'Aggiungi confezione' })).toBeVisible();
  }
}

async function creaTerapia(page: Page, frequenza: string, compila: () => Promise<void>, dose = '1') {
  await page.goto('/#/terapia/nuova');
  await page.getByLabel('Profilo').selectOption({ label: 'Persona A' });
  await page.getByLabel('Medicinale').selectOption({ label: 'Medicinale X' });
  await expect(page.getByLabel('Dose (compresse)')).toHaveValue('');
  await page.getByLabel('Dose (compresse)').fill(dose);
  await page.getByLabel('Frequenza').selectOption(frequenza);
  await compila();
  await premi(page, 'Salva terapia');
  await expect(page.getByRole('button', { name: 'Termina' }).first()).toBeVisible();
}
const allOra = (page: Page, ora: string) => () => page.getByLabel('Orario 1', { exact: true }).fill(ora);

async function scorta(page: Page) {
  await sezione(page, 'Inventario');
  return page.getByText(/scorta valida:/).textContent();
}

test('dal profilo alla dose presa, con la scorta scalata una volta sola e poi ripristinata', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [['2026-11', '50'], ['2027-06', '10'], ['2027-02', '0,5']]);
  await creaTerapia(page, 'giornaliera', allOra(page, '12:30'), '1,5');
  expect(await scorta(page)).toContain('10,5 compresse');
  await sezione(page, 'Oggi');
  await page.getByText(/! Avvisi/).click();
  await expect(page.getByText('confezione scaduta il 30/11/2026')).toBeVisible();

  // Due tocchi nello stesso istante, prima che la schermata si aggiorni.
  await page.getByRole('button', { name: 'Presa', exact: true }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(page.getByText('✓ presa 12:00')).toBeVisible();
  expect(await scorta(page)).toContain(' 9 compresse');
  await page.getByRole('link', { name: 'Medicinale X' }).click();
  await expect(page.getByText('50 compresse')).toBeVisible();

  await sezione(page, 'Oggi');
  await premi(page, 'Annulla');
  await expect(page.getByRole('button', { name: 'Presa', exact: true })).toBeVisible();
  expect(await scorta(page)).toContain('10,5 compresse');
});

test('con la scorta scaduta registra la dose, avvisa e non scala', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [['2026-11', '50']]);
  await creaTerapia(page, 'giornaliera', allOra(page, '12:30'));
  await sezione(page, 'Oggi');
  await premi(page, 'Presa');
  await expect(page.getByText('la scorta valida non copre 1 compressa')).toBeVisible();
  await expect(page.getByText('✓ presa 12:00')).toBeVisible();
  await page.goto('/#/inventario');
  await page.getByRole('link', { name: 'Medicinale X' }).click();
  await expect(page.getByText('50 compresse')).toBeVisible();
});

test('senza conteggio della scorta segna la dose senza avvisi', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [['2028-01', '']], false);
  await creaTerapia(page, 'giornaliera', allOra(page, '12:30'));
  await sezione(page, 'Oggi');
  await premi(page, 'Presa');
  await expect(page.getByText('✓ presa 12:00')).toBeVisible();
  await expect(page.locator('#avviso')).toBeHidden();
});

test('rimanda, cambia orario, e chiede conferma per una dose in anticipo', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [], false);
  await creaTerapia(page, 'giornaliera', allOra(page, '13:30'));
  await sezione(page, 'Oggi');
  page.once('dialog', (d) => d.dismiss());
  await premi(page, 'Presa');
  await expect(page.getByRole('button', { name: 'Presa', exact: true })).toBeVisible();
  await premi(page, '+30 min');
  await page.getByRole('button', { name: /rimandata alle 14:00/ }).click();
  await page.getByLabel('Nuovo orario').fill('2026-12-25T15:15');
  await premi(page, 'Salva');
  await expect(page.getByRole('button', { name: /rimandata alle 15:15/ })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await premi(page, 'Presa');
  await expect(page.getByText('✓ presa 12:00')).toBeVisible();
  await premi(page, 'Annulla');
  await expect(page.getByRole('button', { name: /rimandata alle 15:15/ })).toBeVisible();
  await premi(page, 'Annulla rinvio');
  await expect(page.getByText('rimandata')).toHaveCount(0);
});

test("con l'orario effettivo la correzione sposta la dose successiva, che poi la blocca", async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [], false);
  await creaTerapia(page, 'ore', async () => {
    await page.getByLabel('Ogni quante ore').fill('8');
    await page.getByLabel('Prima dose').fill('2026-12-25T08:00');
    await page.getByLabel('Contare le ore da').selectOption('effettivo');
  });
  await sezione(page, 'Oggi');
  await expect(page.getByText('! non segnata')).toBeVisible();
  await premi(page, 'Presa');
  await expect(page.getByText('20:00')).toBeVisible();
  await page.getByRole('button', { name: /✓ presa 12:00/ }).click();
  await page.getByLabel('Nuovo orario').fill('2026-12-25T12:01');
  await premi(page, 'Salva');
  await expect(page.getByText("L'ora non può essere nel futuro.")).toBeVisible();
  await page.getByLabel('Nuovo orario').fill('2026-12-25T09:00');
  await premi(page, 'Salva');
  await expect(page.getByText('17:00')).toBeVisible();

  page.once('dialog', (d) => d.accept());
  await premi(page, 'Salta');
  await expect(page.getByText('– saltata')).toBeVisible();
  await page.getByRole('button', { name: 'Annulla', exact: true }).first().click();
  await expect(page.getByText('annulla prima quella')).toBeVisible();
  await expect(page.getByText('✓ presa 09:00')).toBeVisible();
});

test('al bisogno registra una dose sola per tocco e chiede conferma per la seconda', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [['2028-01', '10']]);
  await creaTerapia(page, 'bisogno', async () => {});
  await sezione(page, 'Oggi');
  await page.getByRole('button', { name: 'Segna una dose' }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(page.getByText('ultima dose: 12:00')).toBeVisible();
  let domanda = '';
  page.once('dialog', (d) => { domanda = d.message(); void d.dismiss(); });
  await premi(page, 'Segna una dose');
  expect(domanda).toContain('12:00');
  expect(await scorta(page)).toContain(' 9 compresse');
});

test('passa al giorno nuovo con l’app aperta e tiene le dosi non segnate', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [], false);
  await creaTerapia(page, 'giornaliera', allOra(page, '23:00'));
  await sezione(page, 'Oggi');
  await expect(page.getByText('venerdì 25 dicembre')).toBeVisible();
  await page.clock.runFor('12:01:00');
  await expect(page.getByText('sabato 26 dicembre')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Da prima' })).toBeVisible();
  await expect(page.getByText('! non segnata')).toBeVisible();
});

test('la modifica di una terapia vale da quando si sceglie', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [], false);
  await creaTerapia(page, 'giornaliera', allOra(page, '12:30'));
  await sezione(page, 'Oggi');
  await premi(page, 'Presa');
  await expect(page.getByText('✓ presa')).toBeVisible();
  await sezione(page, 'Terapie');
  await premi(page, 'Modifica');
  await expect(page.getByText('è già segnata')).toBeVisible();
  await page.getByLabel('Orario 1', { exact: true }).fill('18:00');
  await page.getByLabel('Le modifiche valgono dal').fill('2026-12-26');
  await expect(page.locator('#anteprima li').first()).toHaveText('sabato 26/12/2026 18:00');
  await premi(page, 'Salva terapia');
  await expect(page.getByText('dal 26/12/2026')).toBeVisible();
  await sezione(page, 'Oggi');
  await expect(page.locator('.dose')).toHaveCount(1);
});

test('si apre e funziona senza rete', async ({ page, context }) => {
  await creaProfilo(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await page.goto('/#/altro');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Persona A' })).toBeVisible();
  await creaMedicinale(page, []);
  await page.goto('/chiavi');
  await expect(page.getByRole('heading', { name: 'Genera le chiavi' })).toBeVisible();
});

test('un backup reimportato restituisce gli stessi dati, uno guasto non cambia nulla', async ({ page }) => {
  await creaProfilo(page);
  await creaMedicinale(page, [['2027-06', '10']]);
  await creaTerapia(page, 'giornaliera', allOra(page, '12:30'));
  await sezione(page, 'Oggi');
  await premi(page, 'Presa');
  await expect(page.getByText('✓ presa')).toBeVisible();
  // La condivisione del sistema non è disponibile nelle prove: si usa lo scaricamento.
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));

  const esporta = async () => {
    await sezione(page, 'Altro');
    const attesa = page.waitForEvent('download');
    await premi(page, 'Esporta i dati');
    const file = await attesa;
    expect(file.suggestedFilename()).toBe('armadietto-2026-12-25.backup.json');
    const pezzi: Buffer[] = [];
    for await (const p of await file.createReadStream()) pezzi.push(p as Buffer);
    return Buffer.concat(pezzi).toString();
  };
  const importa = (contenuto: string) =>
    page.getByLabel('Importa un backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(contenuto) });

  const originale = await esporta();
  expect(JSON.parse(originale).dati.dosi).toHaveLength(1);

  page.once('dialog', (d) => d.accept());
  await page.getByRole('link', { name: 'Persona A' }).click();
  await premi(page, 'Elimina profilo');
  await expect(page.getByRole('heading', { name: 'Altro' })).toBeVisible();
  await importa(originale.replace('"presa"', '"boh"'));
  await expect(page.getByText('Il backup è danneggiato')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Persona A' })).toHaveCount(0);

  await importa(originale);
  page.once('dialog', (d) => d.accept());
  await premi(page, 'Sostituisci i dati');
  await expect(page.getByRole('link', { name: 'Persona A' })).toBeVisible();
  expect(JSON.parse(await esporta()).dati).toEqual(JSON.parse(originale).dati);
});

test('cerca e filtra l’inventario, e tiene i filtri tornando dal dettaglio', async ({ page }) => {
  await creaMedicinale(page, [['2026-11', '5']]);
  await sezione(page, 'Inventario');
  await page.getByLabel('Scadenza').selectOption('inScadenza');
  await expect(page.getByText('Nessun medicinale corrisponde')).toBeVisible();
  await page.getByLabel('Scadenza').selectOption('scaduti');
  await page.getByLabel(/^Cerca/).fill('medicinale x');
  await page.getByRole('link', { name: 'Medicinale X' }).click();
  await page.getByRole('link', { name: '‹ Indietro' }).click();
  await expect(page.getByLabel(/^Cerca/)).toHaveValue('medicinale x');
  await expect(page.getByLabel('Scadenza')).toHaveValue('scaduti');
  await expect(page.getByRole('link', { name: 'Medicinale X' })).toBeVisible();
});

test('nello storico segna una dose vecchia con l’ora scelta, la filtra e la annulla', async ({ page }) => {
  await creaProfilo(page, 'Persona B');
  await creaProfilo(page);
  await creaMedicinale(page, [['2028-01', '10']]);
  await creaTerapia(page, 'giornaliera', allOra(page, '18:00'));
  // Tre giorni dopo la dose del 25 non è più in Oggi.
  await page.clock.setFixedTime(new Date('2026-12-28T12:00:00+01:00'));
  await page.goto('/#/storico');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Dopo ›' })).toBeDisabled();
  await page.getByLabel('Giorno').fill('2026-12-25');
  await expect(page.getByRole('heading', { name: 'venerdì 25 dicembre' })).toBeVisible();
  await expect(page.getByText('! non segnata')).toBeVisible();

  await premi(page, 'Presa');
  await expect(page.getByLabel('Nuovo orario')).toHaveValue('2026-12-25T18:00');
  await page.getByLabel('Nuovo orario').fill('2026-12-28T12:01');
  await premi(page, 'Salva');
  await expect(page.getByText("L'ora non può essere nel futuro.")).toBeVisible();
  await page.getByLabel('Nuovo orario').fill('2026-12-25T18:20');
  await premi(page, 'Salva');
  await expect(page.getByText('✓ presa 25/12 18:20')).toBeVisible();

  await page.getByLabel('Profilo').selectOption({ label: 'Persona B' });
  await expect(page.getByText('Nessuna dose in questo giorno.')).toBeVisible();
  await page.getByLabel('Profilo').selectOption({ label: 'Tutti' });
  await premi(page, 'Annulla');
  await expect(page.getByText('! non segnata')).toBeVisible();
  await premi(page, '‹ Prima');
  await expect(page.getByText('Nessuna dose in questo giorno.')).toBeVisible();
  expect(await scorta(page)).toContain(' 10 compresse');
});
