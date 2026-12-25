/** Chiamate al server. Verso il server partono solo iscrizione push, identificativi casuali e orari. */

export interface VoceServer {
  id: string;
  previsto: number;
  stato: 'in_invio' | 'inviato' | 'errore';
  tentativi: number;
  inviatoAlle: number | null;
  http: number | null;
  motivo: string | null;
}

export interface StatoServer {
  chiavePubblica: string;
  iscritto: boolean;
  inCoda: string[];
  registro: VoceServer[];
}

export interface Accesso {
  codice: string;
  telefono: string;
}

export class ErroreServer extends Error {
  constructor(
    readonly codice: string,
    readonly mancanti: string[] = [],
  ) {
    super(codice);
  }
}

async function chiama<T>({ codice, telefono }: Accesso, metodo: string, percorso: string, corpo?: unknown): Promise<T> {
  let risposta: Response;
  try {
    risposta = await fetch(percorso, {
      method: metodo,
      headers: { Authorization: `Bearer ${codice}`, 'X-Telefono': telefono, 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ErroreServer('rete');
  }
  const dati = (await risposta.json().catch(() => ({}))) as { errore?: string; mancanti?: string[] };
  if (!risposta.ok) throw new ErroreServer(dati.errore ?? `http-${risposta.status}`, dati.mancanti);
  return dati as T;
}

export const leggiStato = (chi: Accesso) => chiama<StatoServer>(chi, 'GET', '/api/stato');
export const inviaIscrizione = (chi: Accesso, iscrizione: PushSubscriptionJSON) =>
  chiama(chi, 'PUT', '/api/telefono', { endpoint: iscrizione.endpoint, keys: iscrizione.keys });
export const modificaCoda = (chi: Accesso, aggiungi: [string, number][], togli: string[]) =>
  chiama(chi, 'POST', '/api/coda', { aggiungi, togli });

const MESSAGGI: Record<string, string> = {
  rete: 'Server non raggiungibile. Controlla la connessione e riprova.',
  'codice-errato': 'Il codice di accesso non è corretto.',
  'nessuna-iscrizione': 'Il server non ha più la tua iscrizione: riattiva le notifiche.',
  'iscrizione-non-valida': 'Le notifiche funzionano solo su iPhone, dalla schermata Home, e su Android con Chrome.',
  'coda-non-valida': "Il server non ha accettato gli orari: controlla che data e ora del telefono siano giuste.",
};

export function descrivi(errore: unknown): string {
  if (!(errore instanceof ErroreServer)) return `Qualcosa non ha funzionato: ${errore instanceof Error ? errore.message : errore}`;
  if (errore.codice === 'da-configurare') {
    return `Il server è attivo, ma in Cloudflare mancano o non sono validi questi secret: ${errore.mancanti.join(', ')}.`;
  }
  return MESSAGGI[errore.codice] ?? `Errore del server (${errore.codice}).`;
}
