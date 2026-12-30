/** File grandi, scaricati alla prima scansione e poi disponibili senza rete. */
import { cercaAic, type VoceAifa } from '../dominio/aifa';
import urlElenco from './aifa.bin?url';
import urlLettore from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { prepara } from './lettore';

/** Il service worker non la cancella quando l'app si aggiorna. */
const CACHE = 'armadietto-pesanti';

export async function scarica(url: string): Promise<Response> {
  const cache = await caches.open(CACHE);
  const salvato = await cache.match(url);
  if (salvato) return salvato;
  const risposta = await fetch(url);
  if (!risposta.ok) throw new Error(`file non disponibile (${risposta.status})`);
  await cache.put(url, risposta.clone()).catch(() => undefined);
  // Il nome contiene un'impronta: le versioni precedenti dello stesso file non servono più.
  const radice = (u: string) => new URL(u, location.origin).pathname.replace(/-[\w-]{8}(\.\w+)$/, '$1');
  for (const r of await cache.keys()) if (radice(r.url) === radice(url) && !r.url.endsWith(url)) await cache.delete(r);
  return risposta;
}

let lettore: Promise<unknown> | undefined;
export function preparaLettore(): Promise<unknown> {
  lettore ??= scarica(urlLettore).then(async (r) => prepara(await r.arrayBuffer())).catch((errore: unknown) => {
    lettore = undefined;
    throw errore;
  });
  return lettore;
}

/** Da chiamare aprendo la scansione, così la ricerca funziona anche se poi manca la rete. */
export const preparaElenco = (): Promise<unknown> => scarica(urlElenco);

/** L'elenco occupa 23 MB una volta aperto: non resta in memoria. */
export async function cercaNellElenco(aic: string): Promise<VoceAifa | null> {
  const { body } = await scarica(urlElenco);
  const aperto = await new Response(body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return cercaAic(new Uint8Array(aperto), aic);
}

/** I nomi dell'elenco, senza ripetizioni. Si legge a pezzi, per non tenere tutto in memoria. */
export async function nomiElenco(): Promise<string[]> {
  const { body } = await scarica(urlElenco);
  const lettura = body!.pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  const nomi = new Set<string>();
  let resto = '';
  for (let pezzo = await lettura.read(); !pezzo.done; pezzo = await lettura.read()) {
    const righe = (resto + pezzo.value).split('\n');
    resto = righe.pop()!;
    for (const riga of righe) nomi.add(riga.split('\t', 2)[1]!);
  }
  nomi.add(resto.split('\t', 2)[1] ?? '');
  return [...nomi];
}
