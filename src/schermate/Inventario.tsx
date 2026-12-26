import { useState } from 'preact/hooks';
import { eliminaMedicinale, salvaConfezione, salvaMedicinale } from '../dati/archivio';
import { filtra, type Filtro } from '../dominio/inventario';
import { conUnita } from '../dominio/quantita';
import { scortaValida, statoScadenza } from '../dominio/scorte';
import { dataDi } from '../dominio/tempo';
import type { Confezione, Medicinale } from '../dominio/tipi';
import { Aggiungi } from './Aggiungi';
import { CATEGORIE, useCampiConfezione, useCampiMedicinale } from './campi';
import { dataBreve, Pagina, perNome, Scelta, Testo, useApp, vai } from './comuni';

const STATI = { scaduta: '✕ scaduta', entro7: '! scade entro 7 giorni', entro30: 'scade entro 30 giorni', valida: '' };

/** Resta impostato quando si torna dal dettaglio di un medicinale. */
let ultimoFiltro: Filtro = { testo: '', categoria: '', stato: '' };

export function Inventario() {
  const { dati, adesso } = useApp();
  const [filtro, setFiltro] = useState(ultimoFiltro);
  const [scansiona, setScansiona] = useState(false);
  const cambia = (parte: Partial<Filtro>) => setFiltro((ultimoFiltro = { ...filtro, ...parte }));
  const oggi = dataDi(adesso);
  const riga = (m: Medicinale) => {
    const sue = dati.confezioni.filter((c) => c.medicinale === m.id && !c.rimossa);
    const prima = sue.filter((c) => c.residua !== 0).map((c) => c.scadenza).sort()[0];
    return (
      <li key={m.id}>
        <a href={`#/medicinale/${m.id}`}><strong>{m.nome}</strong></a>
        {m.contaScorta && <div>scorta valida: {conUnita(scortaValida(sue, oggi), m.unita)}</div>}
        <div>{prima ? `prima scadenza: ${dataBreve(prima)} ${STATI[statoScadenza(prima, oggi)]}` : 'nessuna confezione'}</div>
      </li>
    );
  };
  const elenco = filtra(dati.medicinali, dati.confezioni, filtro, oggi).sort(perNome);
  const archiviati = elenco.filter((m) => m.archiviato);
  if (scansiona) return <Aggiungi aMano={() => vai('medicinale/nuovo')} chiudi={() => setScansiona(false)} />;
  return (
    <>
      <header><h1>Inventario</h1></header>
      <button type="button" onClick={() => setScansiona(true)}>Scansiona</button>
      <button type="button" class="secondario" onClick={() => vai('medicinale/nuovo')}>Nuovo medicinale</button>
      {dati.medicinali.length > 0 && (
        <div class="scheda">
          <Testo nome="Cerca per nome o principio attivo" valore={filtro.testo} cambia={(testo) => cambia({ testo })} />
          <Scelta nome="Categoria" valore={filtro.categoria || 'tutte'} cambia={(v) => cambia({ categoria: v === 'tutte' ? '' : v })} voci={[['tutte', 'Tutte'], ...CATEGORIE]} />
          <Scelta nome="Scadenza" valore={filtro.stato || 'tutte'} cambia={(v) => cambia({ stato: v === 'tutte' ? '' : v })}
            voci={[['tutte', 'Tutte'], ['inScadenza', 'In scadenza entro 30 giorni'], ['scaduti', 'Con confezioni scadute']]} />
        </div>
      )}
      {dati.medicinali.length > 0 && elenco.length === 0 && <p>Nessun medicinale corrisponde alla ricerca.</p>}
      {elenco.length > archiviati.length && <section><ul>{elenco.filter((m) => !m.archiviato).map(riga)}</ul></section>}
      {archiviati.length > 0 && <details><summary>Archiviati ({archiviati.length})</summary><ul>{archiviati.map(riga)}</ul></details>}
    </>
  );
}

export function ModuloMedicinale({ id }: { id: string }) {
  const { dati, avvisa, esegui } = useApp();
  const m = dati.medicinali.find((x) => x.id === id);
  const inUso = m !== undefined && (dati.terapie.some((t) => t.medicinale === m.id) || dati.confezioni.some((c) => c.medicinale === m.id));
  const { campi, leggi } = useCampiMedicinale(m ?? {}, { inUso });

  async function salva(e: Event) {
    e.preventDefault();
    const nuovo = leggi();
    if (typeof nuovo === 'string') return avvisa(nuovo, true);
    if (await esegui(() => salvaMedicinale(nuovo))) vai(`medicinale/${nuovo.id}`);
  }
  return (
    <Pagina titolo={m ? 'Modifica medicinale' : 'Nuovo medicinale'} indietro={m ? `medicinale/${m.id}` : 'inventario'}>
      <form class="scheda" onSubmit={salva}>
        {campi}
        <button type="submit">Salva medicinale</button>
      </form>
    </Pagina>
  );
}

function ModuloConfezione({ medicinale, confezione, chiudi }: { medicinale: Medicinale; confezione?: Confezione; chiudi: () => void }) {
  const { avvisa, esegui } = useApp();
  const { campi, leggi } = useCampiConfezione(confezione ?? {}, medicinale);
  async function salva(e: Event) {
    e.preventDefault();
    const nuova = leggi(medicinale.id);
    if (typeof nuova === 'string') return avvisa(nuova, true);
    if (await esegui(() => salvaConfezione(nuova))) chiudi();
  }
  return (
    <form class="scheda" onSubmit={salva}>
      {campi}
      <div class="riga">
        <button type="submit">Salva confezione</button>
        <button type="button" class="secondario" onClick={chiudi}>Chiudi</button>
      </div>
    </form>
  );
}

export function DettaglioMedicinale({ id }: { id: string }) {
  const { dati, adesso, avvisa, esegui } = useApp();
  const [aperta, setAperta] = useState<string | null>(null);
  const [scansiona, setScansiona] = useState(false);
  const m = dati.medicinali.find((x) => x.id === id);
  if (!m) return <Pagina titolo="Medicinale" indietro="inventario"><p>Questo medicinale non esiste più.</p></Pagina>;
  if (scansiona) {
    return <Aggiungi medicinale={m} aMano={() => { setScansiona(false); setAperta('nuova'); }} chiudi={() => setScansiona(false)} />;
  }
  const oggi = dataDi(adesso);
  const confezioni = dati.confezioni.filter((c) => c.medicinale === id && !c.rimossa).sort((a, b) => a.scadenza.localeCompare(b.scadenza));
  const elimina = async () => {
    if (!confirm(`Eliminare ${m.nome} e le sue confezioni? Se una terapia l'ha usato, viene solo archiviato.`)) return;
    let esito = '';
    if (await esegui(async () => (esito = await eliminaMedicinale(id, Date.now())))) {
      vai('inventario');
      avvisa(`${m.nome}: ${esito}.`);
    }
  };
  return (
    <Pagina titolo={m.nome} indietro="inventario">
      <section>
        <p>{CATEGORIE.find(([c]) => c === m.categoria)![1]}{m.forma && ` · ${m.forma}`}{m.principio && ` · ${m.principio}`}</p>
        {m.scopo && <p>{m.scopo}</p>}
        {m.note && <p>{m.note}</p>}
        {m.contaScorta && <p>Scorta valida: <strong>{conUnita(scortaValida(confezioni, oggi), m.unita)}</strong></p>}
        <div class="riga">
          <button type="button" class="secondario" onClick={() => vai(`medicinale/${id}/modifica`)}>Modifica</button>
          {m.archiviato
            ? <button type="button" class="secondario" onClick={() => esegui(() => salvaMedicinale({ ...m, archiviato: false }))}>Ripristina</button>
            : <button type="button" class="secondario" onClick={elimina}>Elimina</button>}
        </div>
      </section>
      <section>
        <h2>Confezioni</h2>
        <ul>
          {confezioni.map((c) => {
            const stato = statoScadenza(c.scadenza, oggi);
            return (
              <li key={c.id}>
                {aperta === c.id ? <ModuloConfezione medicinale={m} confezione={c} chiudi={() => setAperta(null)} /> : (
                  <>
                    <div>Scade il {dataBreve(c.scadenza)} {STATI[stato] && <span class="attenzione">{STATI[stato]}</span>}</div>
                    {m.contaScorta && <div>{c.residua === null ? 'quantità da inserire' : conUnita(c.residua, m.unita)}</div>}
                    {c.lotto && <div>Lotto {c.lotto}</div>}
                    <div class="riga">
                      <button type="button" class="secondario" onClick={() => setAperta(c.id)}>Modifica</button>
                      <button type="button" class="secondario" onClick={() => confirm('Togliere questa confezione dall’inventario?') && esegui(() => salvaConfezione({ ...c, rimossa: true }))}>Togli</button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {aperta === 'nuova'
          ? <ModuloConfezione medicinale={m} chiudi={() => setAperta(null)} />
          : (
            <>
              <button type="button" onClick={() => setScansiona(true)}>Scansiona confezione</button>
              <button type="button" class="secondario" onClick={() => setAperta('nuova')}>Aggiungi confezione</button>
            </>
          )}
      </section>
    </Pagina>
  );
}
