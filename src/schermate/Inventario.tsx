import { useState } from 'preact/hooks';
import { eliminaMedicinale, salvaConfezione, salvaMedicinale } from '../dati/archivio';
import { filtra, type Filtro } from '../dominio/inventario';
import { conUnita, leggiQuantita, scriviQuantita } from '../dominio/quantita';
import { scortaValida, statoScadenza } from '../dominio/scorte';
import { dataDi, fineMese } from '../dominio/tempo';
import type { Categoria, Confezione, Medicinale } from '../dominio/tipi';
import { dataBreve, nuovoId, Pagina, perNome, Scelta, Testo, useApp, vai } from './comuni';

const STATI = { scaduta: '✕ scaduta', entro7: '! scade entro 7 giorni', entro30: 'scade entro 30 giorni', valida: '' };

/** Resta impostato quando si torna dal dettaglio di un medicinale. */
let ultimoFiltro: Filtro = { testo: '', categoria: '', stato: '' };

export function Inventario() {
  const { dati, adesso } = useApp();
  const [filtro, setFiltro] = useState(ultimoFiltro);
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
  return (
    <>
      <header><h1>Inventario</h1></header>
      <button type="button" onClick={() => vai('medicinale/nuovo')}>Nuovo medicinale</button>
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

const UNITA = ['compresse', 'capsule', 'bustine', 'fiale', 'ml', 'gocce', 'applicazioni'];
const CATEGORIE: [Categoria, string][] = [['farmaco', 'Farmaco'], ['integratore', 'Integratore'], ['veterinario', 'Veterinario']];

export function ModuloMedicinale({ id }: { id: string }) {
  const { dati, avvisa, esegui } = useApp();
  const m = dati.medicinali.find((x) => x.id === id);
  const [nome, setNome] = useState(m?.nome ?? '');
  const [principio, setPrincipio] = useState(m?.principio ?? '');
  const [scopo, setScopo] = useState(m?.scopo ?? '');
  const [categoria, setCategoria] = useState<Categoria | ''>(m?.categoria ?? '');
  const [forma, setForma] = useState(m?.forma ?? '');
  const nota = m !== undefined && !UNITA.includes(m.unita);
  const [unita, setUnita] = useState(nota ? 'altro' : (m?.unita ?? ''));
  const [altra, setAltra] = useState(nota ? m.unita : '');
  const [contaScorta, setContaScorta] = useState(m?.contaScorta ?? true);
  const [soglia, setSoglia] = useState(m?.soglia != null ? scriviQuantita(m.soglia) : '');
  const [note, setNote] = useState(m?.note ?? '');
  const inUso = m !== undefined && (dati.terapie.some((t) => t.medicinale === m.id) || dati.confezioni.some((c) => c.medicinale === m.id));

  async function salva(e: Event) {
    e.preventDefault();
    const misura = (unita === 'altro' ? altra : unita).trim();
    const minimo = soglia.trim() ? leggiQuantita(soglia, true) : null;
    if (!nome.trim() || !categoria || !misura) return avvisa('Completa nome, categoria e unità.', true);
    if (soglia.trim() && minimo === null) return avvisa('La soglia deve essere un numero, per esempio 5.', true);
    const nuovo: Medicinale = {
      id: m?.id ?? nuovoId(), nome: nome.trim(), principio: principio.trim(), scopo: scopo.trim(), categoria, note: note.trim(), forma: forma.trim(),
      unita: misura, contaScorta, aic: m?.aic ?? '', soglia: minimo, archiviato: m?.archiviato ?? false,
    };
    if (await esegui(() => salvaMedicinale(nuovo))) vai(`medicinale/${nuovo.id}`);
  }
  return (
    <Pagina titolo={m ? 'Modifica medicinale' : 'Nuovo medicinale'} indietro={m ? `medicinale/${m.id}` : 'inventario'}>
      <form class="scheda" onSubmit={salva}>
        <Testo nome="Nome" valore={nome} cambia={setNome} obbligatorio />
        <Scelta nome="Categoria" valore={categoria} cambia={setCategoria} voci={CATEGORIE} />
        <Scelta nome="Unità" valore={unita} cambia={setUnita} bloccata={inUso} voci={[...UNITA.map((u): [string, string] => [u, u]), ['altro', 'altro…']]}
          aiuto={inUso ? "Non si può cambiare: ci sono già terapie o confezioni." : 'Vale per le dosi e per le confezioni: non ci sono conversioni.'} />
        {unita === 'altro' && !inUso && <Testo nome="Quale unità" valore={altra} cambia={setAltra} obbligatorio />}
        <label class="spunta"><input type="checkbox" checked={contaScorta} onChange={(e) => setContaScorta(e.currentTarget.checked)} /> Conta la scorta</label>
        {contaScorta && <Testo nome="Soglia di avviso al bisogno (facoltativa)" valore={soglia} cambia={setSoglia} numerico aiuto="Avvisa quando la scorta arriva a questa quantità, solo per le terapie al bisogno." />}
        <Testo nome="Principio attivo (facoltativo)" valore={principio} cambia={setPrincipio} />
        <Testo nome="A cosa serve (facoltativo)" valore={scopo} cambia={setScopo} />
        <Testo nome="Forma (facoltativa)" valore={forma} cambia={setForma} />
        <Testo nome="Note (facoltative)" valore={note} cambia={setNote} />
        <button type="submit">Salva medicinale</button>
      </form>
    </Pagina>
  );
}

function ModuloConfezione({ medicinale, confezione, chiudi }: { medicinale: Medicinale; confezione?: Confezione; chiudi: () => void }) {
  const { avvisa, esegui } = useApp();
  const [soloMese, setSoloMese] = useState(!confezione);
  const [scadenza, setScadenza] = useState(confezione?.scadenza ?? '');
  const [quantita, setQuantita] = useState(confezione?.residua != null ? scriviQuantita(confezione.residua) : '');
  const [lotto, setLotto] = useState(confezione?.lotto ?? '');
  async function salva(e: Event) {
    e.preventDefault();
    if (!(soloMese ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(scadenza)) return avvisa('Scrivi la scadenza.', true);
    const numero = medicinale.contaScorta ? leggiQuantita(quantita, confezione !== undefined) : (confezione?.residua ?? null);
    if (medicinale.contaScorta && numero === null) return avvisa('Scrivi la quantità come numero, per esempio 20 oppure 7,5.', true);
    const riuscito = await esegui(() => salvaConfezione({
      id: confezione?.id ?? nuovoId(), medicinale: medicinale.id, scadenza: soloMese ? fineMese(scadenza) : scadenza, lotto: lotto.trim(),
      iniziale: confezione?.iniziale ?? numero, residua: numero, rimossa: false,
    }));
    if (riuscito) chiudi();
  }
  return (
    <form class="scheda" onSubmit={salva}>
      <Testo nome={soloMese ? 'Scadenza (mese e anno)' : 'Scadenza (giorno)'} tipo={soloMese ? 'month' : 'date'} valore={scadenza} cambia={setScadenza} obbligatorio aiuto={soloMese ? "Vale fino all'ultimo giorno del mese. Formato: AAAA-MM." : undefined} />
      <label class="spunta"><input type="checkbox" checked={!soloMese} onChange={(e) => { setSoloMese(!e.currentTarget.checked); setScadenza(''); }} /> È indicato anche il giorno</label>
      {medicinale.contaScorta && <Testo nome={`Quantità ${confezione ? 'residua ' : ''}(${medicinale.unita})`} valore={quantita} cambia={setQuantita} numerico obbligatorio />}
      <Testo nome="Lotto (facoltativo)" valore={lotto} cambia={setLotto} />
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
  const m = dati.medicinali.find((x) => x.id === id);
  if (!m) return <Pagina titolo="Medicinale" indietro="inventario"><p>Questo medicinale non esiste più.</p></Pagina>;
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
          : <button type="button" onClick={() => setAperta('nuova')}>Aggiungi confezione</button>}
      </section>
    </Pagina>
  );
}
