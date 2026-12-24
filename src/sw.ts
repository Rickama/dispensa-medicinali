/// <reference lib="webworker" />
import { annota, leggiPromemoria, type PromemoriaLocale, salvaPromemoria, type VoceDiario } from './dati/prova';
import { dataOra } from './dominio/promemoria';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

const PREFISSO = 'armadietto-';
const file = self.__WB_MANIFEST;
const CACHE = PREFISSO + impronta(file.map((f) => f.url + (f.revision ?? '')).join('|'));

/** La pagina si salva come "/": Cloudflare reindirizza /index.html, e una risposta reindirizzata non apre l'app offline. */
const PAGINA = new URL('/', self.location.origin).href;
const indirizzi = new Set(file.map((f) => (f.url === 'index.html' ? PAGINA : new URL(f.url, self.location.origin).href)));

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
        if (nome.startsWith(PREFISSO) && nome !== CACHE) await caches.delete(nome);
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
          ? await cache.match(PAGINA)
          : await cache.match(evento.request);
      return salvata ?? fetch(evento.request);
    })(),
  );
});

interface DatiPush {
  id?: string;
  previsto?: number;
}

type NotificaPronta = { data?: DatiPush | null; tag?: string };

/** Il contenuto arriva come dati oppure, con Declarative Web Push, dentro una notifica già pronta. */
function leggiDati(evento: PushEvent): { dati: DatiPush; contenuto: VoceDiario['contenuto'] } {
  const daNotifica = (n: NotificaPronta): DatiPush => (n.data?.id ? n.data : { id: n.tag || undefined });
  try {
    const json = evento.data?.json() as (DatiPush & { notification?: NotificaPronta }) | null | undefined;
    if (json) return { dati: json.notification ? daNotifica(json.notification) : json, contenuto: 'dati' };
  } catch {
    // Contenuto illeggibile: si prova con la notifica pronta, poi resta il testo generico.
  }
  const pronta = (evento as PushEvent & { notification?: NotificaPronta | null }).notification;
  return pronta ? { dati: daNotifica(pronta), contenuto: 'notifica' } : { dati: {}, contenuto: 'assente' };
}

const entro = <T>(ms: number, lavoro: Promise<T>): Promise<T> =>
  Promise.race([lavoro, new Promise<never>((_, rifiuta) => setTimeout(() => rifiuta(new Error('tempo scaduto')), ms))]);

self.addEventListener('push', (evento) => {
  evento.waitUntil(
    (async () => {
      const ricevutoAlle = Date.now();
      const { dati, contenuto } = leggiDati(evento);
      const { id, previsto } = dati;
      let locale: PromemoriaLocale | undefined;
      let testoLocale: VoceDiario['testoLocale'] = 'senza identificativo';
      if (id) {
        try {
          locale = await entro(2000, leggiPromemoria(id));
          testoLocale = locale ? 'trovato' : 'non trovato';
        } catch {
          testoLocale = 'errore';
        }
      }
      const quando = previsto ? ` delle ${dataOra(previsto).slice(-5)}` : '';
      // Va mostrata sempre: iOS può revocare il permesso a chi riceve un push senza mostrarlo.
      // Nella fase 1 il testo di riserva spiega il motivo, per distinguerlo da quello mostrato da iOS.
      await self.registration.showNotification('Armadietto', {
        body: locale?.testo ?? `Promemoria${quando}. Apri l'app. (Testo locale: ${testoLocale})`,
        tag: id ?? 'generico',
        icon: '/icona-192.png',
        lang: 'it',
      });
      await entro(2000, annota({ alle: ricevutoAlle, contenuto, testoLocale })).catch(() => undefined);
      if (locale && !locale.ricevutoAlle) {
        await entro(2000, salvaPromemoria({ ...locale, ricevutoAlle })).catch(() => undefined);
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
      if (finestra) await finestra.focus();
      else await self.clients.openWindow('/');
    })(),
  );
});
