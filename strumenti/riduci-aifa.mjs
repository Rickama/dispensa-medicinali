/**
 * Riduce l'elenco pubblico AIFA (82 MB, CC-BY 4.0) ai campi che servono all'app.
 * Si lancia a mano quando si vuole aggiornarlo: node strumenti/riduci-aifa.mjs
 */
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const FONTE = 'https://drive.aifa.gov.it/farmaci/confezioni_fornitura.csv';
const CAMPI = ['CODICE_AIC', 'DENOMINAZIONE', 'DESCRIZIONE', 'FORMA', 'PA_ASSOCIATI'];
/** Sotto questa soglia l'elenco è quasi certamente incompleto. */
const MINIMO = 100_000;

function dividi(riga) {
  const campi = [''];
  let citato = false;
  for (let i = 0; i < riga.length; i++) {
    const c = riga[i];
    if (c === '"' && citato && riga[i + 1] === '"') campi[campi.length - 1] += riga[++i];
    else if (c === '"') citato = !citato;
    else if (c === ';' && !citato) campi.push('');
    else campi[campi.length - 1] += c;
  }
  return campi;
}

const risposta = await fetch(FONTE);
if (!risposta.ok) throw new Error(`AIFA ha risposto ${risposta.status}`);
const data = new Date(risposta.headers.get('last-modified') ?? Date.now()).toISOString().slice(0, 10);
const righe = new TextDecoder('utf-8', { fatal: true }).decode(await risposta.arrayBuffer()).split(/\r?\n/).filter(Boolean);
const testata = dividi(righe[0]);
const posti = CAMPI.map((c) => testata.indexOf(c));
if (posti.includes(-1)) throw new Error(`Colonne cambiate: ${testata.join(', ')}`);

const voci = new Map();
for (const riga of righe.slice(1)) {
  const campi = dividi(riga);
  if (campi.length !== testata.length) throw new Error(`Riga non valida: ${riga.slice(0, 80)}`);
  const voce = posti.map((p) => campi[p].replace(/\s+/g, ' ').trim());
  if (!/^\d{9}$/.test(voce[0])) throw new Error(`Codice non valido: ${voce[0]}`);
  voci.set(voce[0], voce.join('\t'));
}
if (voci.size < MINIMO) throw new Error(`Solo ${voci.size} confezioni: elenco incompleto`);

// In ordine di codice: l'app cerca per bisezione, senza leggere tutto.
const compresso = gzipSync([...voci.values()].sort().join('\n'), { level: 9 });
writeFileSync(new URL('../src/scansione/aifa.bin', import.meta.url), compresso);
writeFileSync(new URL('../src/scansione/aifa.json', import.meta.url), `${JSON.stringify({ data, confezioni: voci.size })}\n`);
console.log(`${voci.size} confezioni al ${data}, ${Math.round(compresso.length / 1024)} KB`);
