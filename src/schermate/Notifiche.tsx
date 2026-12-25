import { useCallback, useEffect, useState } from 'preact/hooks';
import { descrivi } from '../api';
import { entra, leggiAccesso, leggiRegistro, programmaProva, pushDisponibile } from '../dati/sincronia';
import { oraPrecisa, ritardo } from '../dominio/promemoria';
import { dataDi, oraDi } from '../dominio/tempo';
import type { TipoAvviso } from '../dominio/tipi';
import { dataBreve, Pagina, quando, useApp } from './comuni';

type Registro = Awaited<ReturnType<typeof leggiRegistro>>;
const NOMI: Record<TipoAvviso, string> = { dose: 'Dose', secondo: 'Secondo avviso', riepilogo: 'Scorte e scadenze', rinnovo: 'Rinnovo', prova: 'Prova' };

function esito(v: Registro[number]): string {
  if (v.stato === 'in_invio') return 'Invio in corso';
  if (v.stato === 'errore') return `Non inviata: ${v.http ?? ''} ${v.motivo ?? ''}`;
  return `Inviata alle ${oraPrecisa(v.inviatoAlle ?? 0)} (${ritardo(v.previsto, v.inviatoAlle ?? 0)})`;
}

export function Notifiche() {
  const { adesso, avvisa, esegui, promemoria } = useApp();
  const [dentro, setDentro] = useState<boolean | null>(null);
  const [codice, setCodice] = useState('');
  const [registro, setRegistro] = useState<Registro | null>(null);
  const oggi = dataDi(adesso);

  const carica = useCallback(async () => {
    const accesso = await leggiAccesso();
    setDentro(accesso !== null);
    if (accesso) setRegistro(await leggiRegistro().catch(() => null));
  }, []);
  // Si aggiorna anche quando arriva una notifica o finisce una sincronia.
  useEffect(() => void carica(), [promemoria]);

  const conErrore = (lavoro: () => Promise<void>) => void lavoro().catch((e: unknown) => avvisa(descrivi(e), true));
  const attiva = () => {
    // La richiesta del permesso deve partire subito dal tocco, prima di qualsiasi attesa.
    const permesso = Notification.requestPermission();
    conErrore(async () => {
      if ((await permesso) !== 'granted') return avvisa('Permesso non concesso: senza, i promemoria non possono arrivare.', true);
      await esegui(async () => {});
    });
  };

  return (
    <Pagina titolo="Notifiche" indietro="altro">
      <section>
        <h2>Stato</h2>
        {!promemoria && <p>Controllo i promemoria…</p>}
        {promemoria?.tipo === 'attivi' && <p>✓ Promemoria attivi fino al {dataBreve(dataDi(promemoria.fino))}. Si rinnovano ogni volta che apri l'app con la rete.</p>}
        {promemoria && promemoria.tipo !== 'attivi' && <p class="attenzione">! {promemoria.motivo}</p>}
        {dentro === false && (
          <form onSubmit={(e) => { e.preventDefault(); conErrore(async () => { await entra(codice.trim()); setCodice(''); await esegui(async () => {}); }); }}>
            <label for="codice">Codice di accesso, lo stesso salvato in Cloudflare</label>
            <input id="codice" type="password" autocomplete="off" autocapitalize="off" spellcheck={false} required value={codice} onInput={(e) => setCodice(e.currentTarget.value)} />
            <button type="submit">Entra</button>
          </form>
        )}
        {dentro && promemoria?.tipo === 'spenti' && pushDisponibile() && Notification.permission !== 'denied' && <button type="button" onClick={attiva}>Attiva le notifiche</button>}
        {promemoria?.tipo === 'indietro' && <button type="button" onClick={() => esegui(async () => {})}>Riprova adesso</button>}
        {promemoria?.tipo === 'attivi' && (
          <button type="button" class="secondario" onClick={() => conErrore(async () => {
            const alle = await programmaProva();
            avvisa(`Prova programmata alle ${oraDi(alle)}. Ora chiudi l'app e blocca il telefono.`);
          })}>Prova tra 2 minuti</button>
        )}
      </section>
      {registro && (
        <section>
          <h2>Ultimi avvisi</h2>
          {registro.length === 0 ? <p>Ancora nessun avviso inviato.</p> : (
            <ul>
              {registro.map((v) => (
                <li key={v.id}>
                  <strong>{v.locale ? NOMI[v.locale.tipo] : 'Avviso'} · {quando(v.previsto, oggi)}</strong>
                  <div>{esito(v)}</div>
                  <div>{v.locale?.ricevuto ? `Ricevuta alle ${oraPrecisa(v.locale.ricevuto)} (${ritardo(v.previsto, v.locale.ricevuto)})` : 'Ricezione non registrata'}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <p><a href="/chiavi">Genera chiavi nuove per il server</a></p>
    </Pagina>
  );
}
