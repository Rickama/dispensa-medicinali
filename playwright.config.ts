import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { generaChiavePush } from './src/chiavi';

// Valori finti, creati a ogni ambiente di prova e mai salvati nel repository.
const SEGRETI = '.wrangler/prova.env';
if (!existsSync(SEGRETI)) {
  mkdirSync('.wrangler', { recursive: true });
  writeFileSync(SEGRETI, `CODICE_ACCESSO=codice-solo-per-i-test\nCHIAVE_PUSH='${await generaChiavePush()}'\n`);
}

export default defineConfig({
  testDir: 'test/browser',
  timeout: 20_000,
  // Le prove dell'app usano solo dati nel browser, separati per ogni prova: possono procedere insieme.
  workers: 4,
  use: {
    baseURL: 'http://localhost:8799',
    actionTimeout: 5_000,
    locale: 'it-IT',
    timezoneId: 'Europe/Rome',
    viewport: { width: 393, height: 852 },
    // Le notifiche richiedono Chromium completo, non la versione ridotta.
    channel: 'chromium',
  },
  projects: [{ name: 'chromium', use: { userAgent: devices['Desktop Chrome'].userAgent } }],
  webServer: {
    // Database nuovo a ogni esecuzione: le righe rimaste da prima falserebbero le prove.
    command: `node -e "fs.rmSync('.wrangler/prova',{recursive:true,force:true})" && npx wrangler dev --port 8799 --env-file ${SEGRETI} --persist-to .wrangler/prova --show-interactive-dev-session=false`,
    url: 'http://localhost:8799',
    timeout: 60_000,
    reuseExistingServer: false,
  },
});
