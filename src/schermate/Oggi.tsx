import { useState } from 'preact/hooks';
import { annulla, correggiOra, rimanda, Rifiuto, segna } from '../dati/archivio';
import { avvisi, type Avviso, inCorso, serveBackup } from '../dominio/avvisi';
import { dosiDiOggi, orarioRinviato, type VoceOggi } from '../dominio/oggi';
import { conUnita } from '../dominio/quantita';
import { dataDi, ORA } from '../dominio/tempo';
import type { Profilo, Terapia } from '../dominio/tipi';
import { dataBreve, formatoGiorno, ModuloOrario, OrarioModificabile, perNome, quando, useApp } from './comuni';

const TESTI: Record<Avviso['tipo'], (a: Avviso) => string> = {
  scaduta: (a) => `✕ ${a.medicinale.nome}: confezione scaduta il ${dataBreve(a.data!)}`,
  entro7: (a) => `! ${a.medicinale.nome}: scade il ${dataBreve(a.data!)}`,
  entro30: (a) => `${a.medicinale.nome}: scade il ${dataBreve(a.data!)}`,
  scorta: (a) => `! ${a.medicinale.nome}: la scorta non copre le dosi dal ${dataBreve(a.data!)}`,
  soglia: (a) => `! ${a.medicinale.nome}: scorta sotto la soglia scelta`,
};

function useSegna() {
  const { avvisa, esegui, dati } = useApp();
  return (terapia: Terapia, prevista: VoceOggi['prevista'], stato: 'presa' | 'saltata', effettivo?: number) =>
    esegui(async () => {
      const dose = await segna(terapia.id, prevista, stato, Date.now(), effettivo);
      if (dose && dose.mancante > 0) {
        const m = dati.medicinali.find((x) => x.id === terapia.medicinale);
        avvisa(`Dose registrata, ma la scorta valida non copre ${conUnita(dose.mancante, m?.unita ?? '')}.`, true);
      }
    });
}

/** Con `giorno` è una riga dello storico: "Presa" chiede l'ora, perché quella attuale sarebbe sbagliata. */
export function Riga({ voce, profilo, giorno }: { voce: VoceOggi; profilo?: Profilo; giorno?: string }) {
  const [chiedeOra, setChiedeOra] = useState(false);
  const { dati, adesso, esegui } = useApp();
  const segnaDose = useSegna();
  const { terapia, prevista, registrata, stato, orario } = voce;
  const oggi = dataDi(adesso);
  const m = dati.medicinali.find((x) => x.id === terapia.medicinale)!;
  const rimandata = stato === 'aperta' && registrata?.rimandata != null;
  const passata = stato === 'aperta' && orario < adesso;
  const prova = (nuovo: 'presa' | 'saltata') => {
    if (orario - adesso > ORA && !confirm(`Questa dose è prevista alle ${quando(orario, oggi)}. Segnarla adesso come ${nuovo}?`)) return;
    if (giorno && nuovo === 'presa') return setChiedeOra(true);
    void segnaDose(terapia, prevista, nuovo);
  };
  return (
    <li class={`dose ${stato}`}>
      <div>
        <strong>{quando(prevista.previsto, giorno ?? oggi)}</strong> {profilo && `${profilo.nome}: `}{m.nome} · {conUnita(registrata?.quantita ?? terapia.dose, m.unita)}{terapia.frequenza.tipo === 'bisogno' && ' · al bisogno'}
      </div>
      {stato === 'presa' && (
        <div class="riga">
          <OrarioModificabile ms={registrata!.effettivo!} etichetta="✓ presa" salva={(ms) => esegui(() => correggiOra(prevista.id, ms, Date.now()))} />
          <button type="button" class="secondario" onClick={() => esegui(() => annulla(prevista.id))}>Annulla</button>
        </div>
      )}
      {stato === 'saltata' && (
        <div class="riga">
          <span>– saltata</span>
          <button type="button" class="secondario" onClick={() => esegui(() => annulla(prevista.id))}>Annulla</button>
        </div>
      )}
      {stato === 'aperta' && (
        <>
          {rimandata && (
            <div class="riga">
              <OrarioModificabile ms={orario} etichetta="↻ rimandata alle" salva={(ms) => esegui(async () => {
                if (ms <= Date.now()) throw new Rifiuto("L'orario rimandato deve essere nel futuro.");
                await rimanda(terapia.id, prevista, ms);
              })} />
              <button type="button" class="secondario" onClick={() => esegui(() => annulla(prevista.id))}>Annulla rinvio</button>
            </div>
          )}
          {passata && <span class="attenzione">! non segnata</span>}
          {chiedeOra ? (
            <div>
              <span>A che ora l'hai presa?</span>
              <ModuloOrario ms={Math.min(orario, adesso)} salva={(ms) => segnaDose(terapia, prevista, 'presa', ms)} chiudi={() => setChiedeOra(false)} />
            </div>
          ) : <div class="riga">
            <button type="button" onClick={() => prova('presa')}>Presa</button>
            <button type="button" class="secondario" onClick={() => prova('saltata')}>Salta</button>
            {!giorno && <button type="button" class="secondario" onClick={() => esegui(() => rimanda(terapia.id, prevista, orarioRinviato(orario, Date.now())))}>+30 min</button>}
          </div>}
        </>
      )}
    </li>
  );
}

function AlBisogno({ terapia }: { terapia: Terapia }) {
  const { dati, adesso, esegui } = useApp();
  const segnaDose = useSegna();
  const oggi = dataDi(adesso);
  const m = dati.medicinali.find((x) => x.id === terapia.medicinale)!;
  const sue = dati.dosi.filter((d) => d.terapia === terapia.id);
  // L'ultima dose conta anche se viene da un'altra terapia dello stesso profilo con lo stesso medicinale.
  const simili = new Set(dati.terapie.filter((t) => t.profilo === terapia.profilo && t.medicinale === terapia.medicinale).map((t) => t.id));
  const ultima = dati.dosi
    .filter((d) => simili.has(d.terapia) && d.stato === 'presa')
    .sort((a, b) => b.effettivo! - a.effettivo!)[0];
  // Numero fissato dalla schermata: due tocchi rapidi registrano una dose sola.
  const numero = Math.max(-1, ...sue.map((d) => d.numero ?? -1)) + 1;
  const registra = () => {
    const recente = ultima && adesso - ultima.effettivo! < 24 * ORA;
    if (recente && !confirm(`Ultima dose di ${m.nome}: ${quando(ultima.effettivo!, oggi)}. Registrarne un'altra adesso?`)) return;
    const previsto = Math.floor(Date.now() / 60_000) * 60_000;
    void segnaDose(terapia, { id: `${terapia.id}|${numero}`, numero, previsto }, 'presa');
  };
  return (
    <li class="dose">
      <div>{m.nome} · {conUnita(terapia.dose, m.unita)}</div>
      {ultima ? (
        <div class="riga">
          <OrarioModificabile ms={ultima.effettivo!} etichetta="ultima dose:" salva={(ms) => esegui(() => correggiOra(ultima.id, ms, Date.now()))} />
          {ultima.terapia === terapia.id && dataDi(ultima.segnata!) === oggi && (
            <button type="button" class="secondario" onClick={() => esegui(() => annulla(ultima.id))}>Annulla</button>
          )}
        </div>
      ) : <span>nessuna dose registrata</span>}
      <button type="button" onClick={registra}>Segna una dose</button>
    </li>
  );
}

function Promemoria() {
  const { promemoria } = useApp();
  if (!promemoria) return <p class="nota">Controllo i promemoria…</p>;
  if (promemoria.tipo === 'attivi') return <p class="nota">Promemoria attivi fino al {dataBreve(dataDi(promemoria.fino)).slice(0, 5)}</p>;
  return (
    <p class="nota">
      <span class="attenzione">! Promemoria {promemoria.tipo === 'spenti' ? 'non attivi su questo telefono' : 'non aggiornati'}.</span>{' '}
      {promemoria.motivo} <a href="#/notifiche">Vai a Notifiche</a>
    </p>
  );
}

export function Oggi() {
  const { dati, adesso } = useApp();
  const voci = dosiDiOggi(dati.terapie, dati.dosi, adesso);
  const daPrima = voci.filter((v) => v.prima);
  const elenco = avvisi(dati, adesso);
  const profili = [...dati.profili].sort(perNome);
  const backup = serveBackup(dati.medicinali.length > 0, dati.ultimoBackup, adesso);
  const quantiAvvisi = elenco.length + Number(backup);
  return (
    <>
      <header>
        <h1>Oggi</h1>
        <p>{formatoGiorno(dataDi(adesso))}</p>
      </header>
      <Promemoria />
      {quantiAvvisi > 0 && (
        <details>
          <summary>! Avvisi ({quantiAvvisi})</summary>
          <ul>
            {elenco.map((a, i) => <li key={i}><a href={`#/medicinale/${a.medicinale.id}`}>{TESTI[a.tipo](a)}</a></li>)}
            {backup && <li><a href="#/altro">Fai un backup dei dati</a></li>}
          </ul>
        </details>
      )}
      {dati.terapie.length === 0 && (
        <section>
          <h2>Per iniziare</h2>
          <ol>
            <li><a href="#/profilo/nuovo">Aggiungi un profilo</a></li>
            <li><a href="#/medicinale/nuovo">Aggiungi un medicinale</a></li>
            <li><a href="#/terapia/nuova">Aggiungi una terapia</a></li>
          </ol>
        </section>
      )}
      {daPrima.length > 0 && (
        <section>
          <h2>Da prima</h2>
          <ul>{daPrima.map((v) => <Riga key={v.prevista.id} voce={v} profilo={profili.find((p) => p.id === v.terapia.profilo)} />)}</ul>
        </section>
      )}
      {profili.map((p) => {
        const sue = voci.filter((v) => !v.prima && v.terapia.profilo === p.id);
        const bisogno = dati.terapie.filter((t) => t.profilo === p.id && t.frequenza.tipo === 'bisogno' && inCorso(t, adesso));
        if (sue.length + bisogno.length === 0) return null;
        return (
          <section key={p.id} style={{ borderLeft: `6px solid ${p.colore}` }}>
            <h2>{p.nome}</h2>
            {sue.length > 0 && <ul>{sue.map((v) => <Riga key={v.prevista.id} voce={v} />)}</ul>}
            {bisogno.length > 0 && <><h3>Al bisogno</h3><ul>{bisogno.map((t) => <AlBisogno key={t.id} terapia={t} />)}</ul></>}
          </section>
        );
      })}
      {dati.terapie.length > 0 && voci.length === 0 && <p>Nessuna dose prevista per oggi.</p>}
      {dati.terapie.length > 0 && <p><a href="#/storico">Vedi i giorni passati</a></p>}
    </>
  );
}
