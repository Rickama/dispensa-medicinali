import { descrivi, ErroreServer, inviaIscrizione, leggiStato, programma, type StatoServer, type VoceServer } from './api';
import { casuale, generaChiavePush } from './chiavi';
import { leggiCodice, leggiDiario, salvaCodice, salvaPromemoria, togliPromemoria, tuttiIPromemoria } from './dati/prova';
import { base64url } from './dominio/base64url';
import { controllaOrario, dataOra, type Formato, MINUTO, oraPrecisa, ritardo, traMinuti } from './dominio/promemoria';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let codice: string | undefined;
let stato: StatoServer | undefined;

function avvisa(testo: string, errore = false): void {
  el('avviso').textContent = testo;
  el('avviso').classList.toggle('errore', errore);
  el('avviso').hidden = false;
}

const dallaHome = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const pushDisponibile = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Disabilita il pulsante durante il lavoro e mostra gli errori. */
async function conPulsante(pulsante: HTMLButtonElement, lavoro: () => Promise<void>): Promise<void> {
  if (pulsante.disabled) return;
  pulsante.disabled = true;
  try {
    await lavoro();
  } catch (errore) {
    avvisa(descrivi(errore), true);
  } finally {
    pulsante.disabled = false;
  }
}

async function iscrizioneAttuale(): Promise<PushSubscription | null> {
  if (!pushDisponibile() || Notification.permission !== 'granted') return null;
  return (await navigator.serviceWorker.ready).pushManager.getSubscription();
}

function stessaChiave(iscrizione: PushSubscription, chiave: string): boolean {
  const attuale = iscrizione.options.applicationServerKey;
  return attuale !== null && base64url(new Uint8Array(attuale)) === chiave;
}

function descriviVoce(voce: VoceServer): string {
  switch (voce.stato) {
    case 'in_coda':
      return voce.tentativi > 0 ? `In coda, nuovo tentativo in corso (${voce.motivo ?? 'errore'})` : 'In coda';
    case 'in_invio':
      return 'Invio in corso';
    case 'inviato':
      return `Inviata alle ${oraPrecisa(voce.inviatoAlle ?? 0)} (${ritardo(voce.previsto, voce.inviatoAlle ?? 0)})`;
    case 'errore':
      return `Non inviata: ${voce.http ?? ''} ${voce.motivo ?? ''}`.trim();
  }
}

async function mostraRegistro(): Promise<void> {
  const locali = new Map((await tuttiIPromemoria()).map((p) => [p.id, p]));
  const righe = (stato?.registro ?? []).map((voce) => {
    const riga = document.createElement('li');
    const titolo = document.createElement('strong');
    titolo.textContent = `Prova ${voce.formato}, prevista ${dataOra(voce.previsto)}`;
    const server = document.createElement('span');
    server.textContent = descriviVoce(voce);
    const telefono = document.createElement('span');
    const ricevuta = locali.get(voce.id)?.ricevutoAlle;
    telefono.textContent = ricevuta
      ? `Ricevuta alle ${oraPrecisa(ricevuta)} (${ritardo(voce.previsto, ricevuta)})`
      : 'Ricezione non registrata';
    riga.append(titolo, server, telefono);
    return riga;
  });
  if (righe.length === 0) {
    const vuota = document.createElement('li');
    vuota.textContent = 'Nessuna prova programmata.';
    righe.push(vuota);
  }
  el('registro').replaceChildren(...righe);
  el('diario').replaceChildren(
    ...(await leggiDiario()).map((voce) => {
      const riga = document.createElement('li');
      riga.textContent = `${oraPrecisa(voce.alle)}: contenuto ${voce.contenuto}, testo locale ${voce.testoLocale}`;
      return riga;
    }),
  );
  el('sezione-diario').hidden = el('diario').childElementCount === 0;
}

async function mostra(): Promise<void> {
  const dentro = stato !== undefined;
  el('installa').hidden = dallaHome();
  el('accesso').hidden = codice !== undefined;
  el('prove').hidden = !dentro;
  el('sezione-registro').hidden = !dentro;
  el('chiavi').hidden = dentro;
  if (!stato) return;

  const iscrizione = await iscrizioneAttuale();
  const attive = iscrizione !== null && stato.iscritto && stessaChiave(iscrizione, stato.chiavePubblica);
  let testo = 'Le notifiche non sono ancora attive.';
  if (attive) testo = 'Notifiche attive su questo telefono.';
  else if (!pushDisponibile()) testo = "Qui le notifiche non sono disponibili: apri l'app dalla schermata Home dell'iPhone.";
  else if (Notification.permission === 'denied') testo = 'Notifiche bloccate: riattivale in Impostazioni > Notifiche > Armadietto.';
  el('stato-notifiche').textContent = testo;
  el('attiva').hidden = attive;
  el<HTMLButtonElement>('attiva').disabled = !pushDisponibile();
  el<HTMLButtonElement>('tra-due').disabled = !attive;
  el('modulo-orario').querySelector('button')!.disabled = !attive;
  await mostraRegistro();
}

async function aggiorna(): Promise<void> {
  if (!codice) return mostra();
  stato = await leggiStato(codice);
  // Se il server ha perso l'iscrizione, o iOS l'ha rinnovata, la si rimanda a ogni apertura.
  const iscrizione = await iscrizioneAttuale();
  if (iscrizione && stessaChiave(iscrizione, stato.chiavePubblica)) {
    await inviaIscrizione(codice, iscrizione.toJSON());
    stato.iscritto = true;
  }
  await mostra();
}

async function programmaProva(previsto: number, formato: Formato): Promise<void> {
  const esito = controllaOrario(previsto, Date.now());
  if (esito !== 'valido') throw new ErroreServer(`orario-${esito}`);
  const id = casuale(16);
  // Prima sul telefono, così il testo è già pronto quando arriva la notifica.
  await salvaPromemoria({ id, previsto, formato, testo: `Prova ${formato} delle ${dataOra(previsto).slice(-5)}: testo letto dal telefono.` });
  try {
    await programma(codice!, id, previsto, formato);
  } catch (errore) {
    // Senza risposta il server potrebbe averla accettata: in quel caso il testo serve ancora.
    if (!(errore instanceof ErroreServer && errore.codice === 'rete')) await togliPromemoria(id);
    throw errore;
  }
}

/** Due notifiche a un minuto di distanza, una per formato, per confrontarle nelle stesse condizioni. */
async function programmaConfronto(previsto: number): Promise<void> {
  await programmaProva(previsto, 'A');
  await programmaProva(previsto + MINUTO, 'B');
  await aggiorna();
  avvisa(`Programmate: prova A ${dataOra(previsto)}, prova B ${dataOra(previsto + MINUTO)}. Ora chiudi l'app e blocca il telefono.`);
}

el('modulo-codice').addEventListener('submit', (evento) => {
  evento.preventDefault();
  const pulsante = el('modulo-codice').querySelector('button')!;
  void conPulsante(pulsante, async () => {
    const inserito = el<HTMLInputElement>('codice').value.trim();
    stato = await leggiStato(inserito);
    await salvaCodice(inserito);
    codice = inserito;
    el('avviso').hidden = true;
    await aggiorna();
  });
});

el('attiva').addEventListener('click', () => {
  // La richiesta del permesso deve partire subito dal tocco, prima di qualsiasi attesa.
  const permesso = Notification.requestPermission();
  void conPulsante(el<HTMLButtonElement>('attiva'), async () => {
    if ((await permesso) !== 'granted') {
      await mostra();
      return avvisa('Permesso non concesso: senza, le notifiche non possono arrivare.', true);
    }
    const { pushManager } = await navigator.serviceWorker.ready;
    let iscrizione = await pushManager.getSubscription();
    if (iscrizione && !stessaChiave(iscrizione, stato!.chiavePubblica)) {
      await iscrizione.unsubscribe();
      iscrizione = null;
    }
    iscrizione ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: stato!.chiavePubblica });
    await inviaIscrizione(codice!, iscrizione.toJSON());
    await aggiorna();
    avvisa('Notifiche attivate.');
  });
});

el('tra-due').addEventListener('click', () => {
  void conPulsante(el<HTMLButtonElement>('tra-due'), () => programmaConfronto(traMinuti(Date.now(), 2)));
});

el('modulo-orario').addEventListener('submit', (evento) => {
  evento.preventDefault();
  const pulsante = el('modulo-orario').querySelector('button')!;
  void conPulsante(pulsante, () => programmaConfronto(new Date(el<HTMLInputElement>('orario').value).getTime()));
});

el('aggiorna').addEventListener('click', () => void conPulsante(el<HTMLButtonElement>('aggiorna'), aggiorna));

el('genera').addEventListener('click', () => {
  void conPulsante(el<HTMLButtonElement>('genera'), async () => {
    el<HTMLTextAreaElement>('valore-codice').value = casuale(18);
    el<HTMLTextAreaElement>('valore-chiave').value = await generaChiavePush();
    el('valori').hidden = false;
  });
});

for (const pulsante of document.querySelectorAll<HTMLButtonElement>('[data-copia]')) {
  pulsante.addEventListener('click', () => {
    const campo = el<HTMLTextAreaElement>(pulsante.dataset.copia!);
    navigator.clipboard.writeText(campo.value).then(
      () => avvisa('Copiato. Incollalo nel secret di Cloudflare.'),
      () => {
        campo.select();
        avvisa('Copia automatica non riuscita: copia a mano il testo selezionato.', true);
      },
    );
  });
}

const aggiornaSenzaBloccare = () =>
  aggiorna().catch(async (errore: unknown) => {
    await mostra();
    avvisa(descrivi(errore), true);
  });

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && codice) void aggiornaSenzaBloccare();
});

async function avvia(): Promise<void> {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', () => void aggiornaSenzaBloccare());
    navigator.serviceWorker.register('/sw.js').catch((errore: unknown) => avvisa(descrivi(errore), true));
  }
  codice = await leggiCodice();
  await aggiornaSenzaBloccare();
}

void avvia();
