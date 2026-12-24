import type { Formato } from './dominio/promemoria';

/** Chiamate al server. Verso il server partono solo iscrizione push, identificativi casuali e orari. */

export interface VoceServer {
  id: string;
  previsto: number;
  formato: Formato;
  stato: 'in_coda' | 'in_invio' | 'inviato' | 'errore';
  tentativi: number;
  inviatoAlle: number | null;
  http: number | null;
  motivo: string | null;
}

export interface StatoServer {
  chiavePubblica: string;
  iscritto: boolean;
  registro: VoceServer[];
}

export class ErroreServer extends Error {
  constructor(
    readonly codice: string,
    readonly mancanti: string[] = [],
  ) {
    super(codice);
  }
}

async function chiama<T>(codiceAccesso: string, metodo: string, percorso: string, corpo?: unknown): Promise<T> {
  let risposta: Response;
  try {
    risposta = await fetch(percorso, {
      method: metodo,
      headers: { Authorization: `Bearer ${codiceAccesso}`, 'Content-Type': 'application/json' },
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

export const leggiStato = (codice: string) => chiama<StatoServer>(codice, 'GET', '/api/stato');
export const inviaIscrizione = (codice: string, iscrizione: PushSubscriptionJSON) =>
  chiama(codice, 'PUT', '/api/iscrizione', { endpoint: iscrizione.endpoint, keys: iscrizione.keys });
export const programma = (codice: string, id: string, previsto: number, formato: Formato) =>
  chiama(codice, 'POST', '/api/promemoria', { id, previsto, formato });

const MESSAGGI: Record<string, string> = {
  rete: 'Server non raggiungibile. Controlla la connessione e riprova.',
  'codice-errato': 'Il codice di accesso non è corretto.',
  'orario-passato': "L'orario è già passato: scegline uno futuro.",
  'orario-troppo-lontano': 'Puoi programmare al massimo 30 giorni avanti.',
  'nessuna-iscrizione': 'Il server non ha più la tua iscrizione: tocca di nuovo "Attiva le notifiche".',
  'iscrizione-non-valida': "Il server ha rifiutato l'iscrizione: le notifiche si provano solo da iPhone.",
};

export function descrivi(errore: unknown): string {
  if (!(errore instanceof ErroreServer)) return `Qualcosa non ha funzionato: ${errore instanceof Error ? errore.message : errore}`;
  if (errore.codice === 'da-configurare') {
    return `Il server è attivo, ma in Cloudflare mancano o non sono validi questi secret: ${errore.mancanti.join(', ')}.`;
  }
  return MESSAGGI[errore.codice] ?? `Errore del server (${errore.codice}).`;
}
