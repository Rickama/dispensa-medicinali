/// <reference lib="webworker" />
import { cambiaMostrati, leggiImpostazione, leggiPromemoria, leggiTutto, segnaRicevuto } from './dati/archivio';
import { dataOra } from './dominio/promemoria';
import { componi, type Notifica } from './dominio/testi';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

const PREFISSO = 'armadietto-';
/** Lettori di codici e scritte, elenco AIFA: li gestisce `src/scansione/file.ts`. */
const PESANTI = 'armadietto-pesanti';
const file = self.__WB_MANIFEST;
const CACHE = PREFISSO + impronta(file.map((f) => f.url + (f.revision ?? '')).join('|'));

/** Le pagine si salvano senza ".html": Cloudflare reindirizza, e una risposta reindirizzata non apre l'app offline. */
const PAGINA = new URL('/', self.location.origin).href;
const CHIAVI = new URL('/chiavi', self.location.origin).href;
const indirizzi = new Set(
  file.map((f) => (f.url === 'index.html' ? PAGINA : f.url === 'chiavi.html' ? CHIAVI : new URL(f.url, self.location.origin).href)),
);

/** Cambia nome alla cache quando cambia un file qualsiasi. */
function impronta(testo: string): string {
  let h = 5381;
  for (let i = 0; i < testo.length; i++) h = ((h * 33) ^ testo.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll([...indirizzi].map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) {
        if (nome.startsWith(PREFISSO) && nome !== CACHE && nome !== PESANTI) await caches.delete(nome);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  evento.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const salvata =
        evento.request.mode === 'navigate'
          ? await cache.match(url.pathname === '/chiavi' ? CHIAVI : PAGINA)
          : await cache.match(evento.request);
      // La libreria che legge le scritte chiede da sola i suoi file.
      return salvata ?? (await caches.match(evento.request, { cacheName: PESANTI })) ?? fetch(evento.request);
    })(),
  );
});

interface DatiPush {
  id?: string;
  previsto?: number;
}

function leggiDati(evento: PushEvent): DatiPush {
  try {
    return (evento.data?.json() as DatiPush | null | undefined) ?? {};
  } catch {
    // Contenuto illeggibile: resta il testo generico.
    return {};
  }
}

const entro = <T>(ms: number, lavoro: Promise<T>): Promise<T> =>
  Promise.race([lavoro, new Promise<never>((_, rifiuta) => setTimeout(() => rifiuta(new Error('tempo scaduto')), ms))]);

/** Su iOS 27.2.1 una notifica con la stessa etichetta si aggiunge invece di sostituire: la precedente va tolta a mano. */
async function togliPrecedenti(tag: string): Promise<void> {
  for (const n of await self.registration.getNotifications()) if (n.tag === tag) n.close();
}

async function notificaLocale(id: string, adesso: number): Promise<Notifica | null> {
  const riga = await leggiPromemoria(id);
  if (!riga) return null;
  return componi(riga, await leggiTutto(), adesso, (await leggiImpostazione('mostrati')) ?? []);
}

self.addEventListener('push', (evento) => {
  evento.waitUntil(
    (async () => {
      const adesso = Date.now();
      const { id, previsto } = leggiDati(evento);
      // Si registra subito: se poi la notifica non compare, il registro dice comunque che l'avviso è arrivato.
      const registrato = id ? entro(5000, segnaRicevuto(id, adesso)).catch(() => undefined) : undefined;
      const notifica = id ? await entro(2000, notificaLocale(id, adesso)).catch(() => null) : null;
      const quando = previsto ? ` delle ${dataOra(previsto).slice(-5)}` : '';
      // Va mostrata sempre: iOS può revocare il permesso a chi riceve un push senza mostrarlo.
      const opzioni: NotificationOptions & { renotify?: boolean } = {
        body: notifica?.corpo ?? `Promemoria${quando}. Apri l'app.`,
        tag: notifica?.tag ?? id ?? 'generico',
        // Un richiamo prende il posto dell'avviso prima, ma deve farsi sentire lo stesso.
        renotify: true,
        icon: '/icona-192.png',
        lang: 'it',
      };
      await entro(1000, togliPrecedenti(opzioni.tag!)).catch(() => undefined);
      await self.registration.showNotification(notifica?.titolo ?? 'Armadietto', opzioni);
      await registrato;
      if (notifica && notifica.mostrate.length > 0) {
        const { mostrate } = notifica;
        await entro(2000, cambiaMostrati((prima) => [...prima, ...mostrate])).catch(() => undefined);
      }
      for (const finestra of await self.clients.matchAll({ type: 'window' })) finestra.postMessage('aggiorna');
    })(),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  evento.waitUntil(
    (async () => {
      const [finestra] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!finestra) return void (await self.clients.openWindow('/#/oggi'));
      finestra.postMessage('oggi');
      await finestra.focus();
    })(),
  );
});
