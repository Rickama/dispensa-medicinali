import { useState } from 'preact/hooks';
import { modificaTerapia, salvaTerapia, terminaTerapia } from '../dati/archivio';
import { inCorso } from '../dominio/avvisi';
import { frequenzaValida } from '../dominio/backup';
import { conUnita, leggiQuantita, scriviQuantita } from '../dominio/quantita';
import { dataDi, istante, oraDi, piuGiorni } from '../dominio/tempo';
import { doseAperta, prossimeDosi, versioniAttuali } from '../dominio/terapie';
import type { Frequenza, Terapia } from '../dominio/tipi';
import { dataBreve, descriviFrequenza, GIORNI, nuovoId, Pagina, perNome, quando, Scelta, Testo, useApp, vai } from './comuni';

export function Terapie() {
  const { dati, adesso, esegui } = useApp();
  const finite = (t: Terapia) => t.a !== null && t.a <= adesso;
  const ultime = versioniAttuali(dati.terapie, adesso);
  const riga = (t: Terapia) => {
    const m = dati.medicinali.find((x) => x.id === t.medicinale)!;
    return (
      <li key={t.id}>
        <strong>{m.nome}</strong> · {conUnita(t.dose, m.unita)}
        <div>{descriviFrequenza(t.frequenza)}</div>
        {!inCorso(t, adesso) && !finite(t) && <div>dal {dataBreve(dataDi(t.da))}</div>}
        {t.a !== null && <div>{finite(t) ? 'terminata il' : 'fino al'} {dataBreve(dataDi(t.a - 1))}</div>}
        {!finite(t) && (
          <div class="riga">
            <button type="button" class="secondario" onClick={() => vai(`terapia/${t.id}`)}>Modifica</button>
            <button type="button" class="secondario" onClick={() => confirm(`Terminare la terapia con ${m.nome}? Le dosi già segnate restano.`) && esegui(() => terminaTerapia(t.id, Date.now()))}>Termina</button>
          </div>
        )}
      </li>
    );
  };
  const concluse = ultime.filter(finite);
  return (
    <>
      <header><h1>Terapie</h1></header>
      <button type="button" onClick={() => vai('terapia/nuova')}>Nuova terapia</button>
      {[...dati.profili].sort(perNome).map((p) => {
        const sue = ultime.filter((t) => t.profilo === p.id && !finite(t));
        return sue.length > 0 && <section key={p.id} style={{ borderLeft: `6px solid ${p.colore}` }}><h2>{p.nome}</h2><ul>{sue.map(riga)}</ul></section>;
      })}
      {concluse.length > 0 && <details><summary>Terminate ({concluse.length})</summary><ul>{concluse.map(riga)}</ul></details>}
    </>
  );
}

type Tipo = Frequenza['tipo'];
const TIPI: [Tipo, string][] = [
  ['giornaliera', 'Ogni giorno'], ['settimana', 'Giorni della settimana'], ['alterni', 'A giorni alterni'],
  ['mese', 'Una volta al mese'], ['ore', 'Ogni X ore'], ['bisogno', 'Al bisogno'],
];

export function ModuloTerapia({ id }: { id: string }) {
  const { dati, adesso, avvisa, esegui } = useApp();
  const vecchia = dati.terapie.find((t) => t.id === id);
  const f = vecchia?.frequenza;
  const oggi = dataDi(adesso);
  const [profilo, setProfilo] = useState(vecchia?.profilo ?? '');
  const [medicinale, setMedicinale] = useState(vecchia?.medicinale ?? '');
  const [dose, setDose] = useState(vecchia ? scriviQuantita(vecchia.dose) : '');
  const [tipo, setTipo] = useState<Tipo | ''>(f?.tipo ?? '');
  const [orari, setOrari] = useState<string[]>(f && 'orari' in f ? f.orari : ['']);
  const [giorni, setGiorni] = useState<number[]>(f?.tipo === 'settimana' ? f.giorni : []);
  const [dal, setDal] = useState(f?.tipo === 'alterni' ? f.dal : oggi);
  const [giorno, setGiorno] = useState(f?.tipo === 'mese' ? String(f.giorno) : '');
  const [ore, setOre] = useState(f?.tipo === 'ore' ? String(f.ore) : '');
  const [conta, setConta] = useState<'previsto' | 'effettivo' | ''>(f?.tipo === 'ore' ? f.conta : '');
  const [prima, setPrima] = useState(() => {
    if (!vecchia || f?.tipo !== 'ore') return '';
    const prossima = f.conta === 'effettivo' ? doseAperta(vecchia, dati.dosi)?.previsto : prossimeDosi(vecchia, adesso, 1)[0];
    return prossima === undefined ? '' : `${dataDi(prossima)}T${oraDi(prossima)}`;
  });
  const [inizio, setInizio] = useState(vecchia && vecchia.da > adesso ? dataDi(vecchia.da) : oggi);
  const [fine, setFine] = useState(vecchia?.a ? dataDi(vecchia.a - 1) : '');

  const m = dati.medicinali.find((x) => x.id === medicinale);

  /** La terapia scritta nel modulo, o il motivo per cui non è completa. */
  function componi(ora: number): Terapia | string {
    if (!profilo || !medicinale || !tipo) return 'Scegli profilo, medicinale e frequenza.';
    const quantita = leggiQuantita(dose);
    if (quantita === null) return 'Scrivi la dose come numero, per esempio 1 oppure 0,5.';
    const primaDose = prima ? istante(prima.slice(0, 10), prima.slice(11, 16)) : NaN;
    const frequenza = {
      tipo,
      ...(tipo === 'settimana' && { giorni }),
      ...(tipo === 'alterni' && { dal }),
      ...(tipo === 'mese' && { giorno: Number(giorno) }),
      ...(tipo === 'ore' ? { ore: Number(ore), prima: primaDose, conta } : tipo !== 'bisogno' && { orari }),
    };
    if (!frequenzaValida(frequenza)) return 'Completa la frequenza: giorni, orari o ore mancano o non sono validi.';
    if (frequenza.tipo !== 'ore' && !inizio) return 'Scegli il giorno di inizio.';
    const da = frequenza.tipo === 'ore' ? primaDose : inizio <= oggi ? ora : istante(inizio, '00:00');
    const a = fine ? istante(piuGiorni(fine, 1), '00:00') : null;
    if (a !== null && a <= da) return "La fine viene prima dell'inizio.";
    return { id: nuovoId(), serie: vecchia?.serie ?? nuovoId(), profilo, medicinale, dose: quantita, frequenza, da, a };
  }

  const bozza = componi(adesso);
  const prossime = typeof bozza === 'string' ? [] : prossimeDosi(bozza, bozza.da, 6);
  const serie = new Set(dati.terapie.filter((t) => t.serie === vecchia?.serie).map((t) => t.id));
  const giaSegnate = typeof bozza === 'string' ? [] : dati.dosi.filter((d) => serie.has(d.terapia) && d.stato !== 'aperta' && d.previsto >= bozza.da);

  async function salva(e: Event) {
    e.preventDefault();
    const t = componi(Date.now());
    if (typeof t === 'string') return avvisa(t, true);
    if (t.frequenza.tipo !== 'bisogno' && prossimeDosi(t, t.da, 1).length === 0) return avvisa('Con queste date non è prevista nessuna dose.', true);
    if (await esegui(() => (vecchia ? modificaTerapia(vecchia.id, t) : salvaTerapia(t)))) vai('terapie');
  }

  if (id !== 'nuova' && !vecchia) return <Pagina titolo="Terapia" indietro="terapie"><p>Questa terapia non esiste più.</p></Pagina>;
  const attivi = dati.medicinali.filter((x) => !x.archiviato || x.id === medicinale);
  return (
    <Pagina titolo={vecchia ? 'Modifica terapia' : 'Nuova terapia'} indietro="terapie">
      <p class="nota">Copia dose e orari dalla ricetta o dal foglietto: l'app non li propone e non li controlla.</p>
      <form class="scheda" onSubmit={salva}>
        <Scelta nome="Profilo" valore={profilo} cambia={setProfilo} bloccata={!!vecchia} voci={[...dati.profili].sort(perNome).map((p) => [p.id, p.nome])} />
        <Scelta nome="Medicinale" valore={medicinale} cambia={setMedicinale} bloccata={!!vecchia} voci={[...attivi].sort(perNome).map((x) => [x.id, x.nome])} />
        <Testo nome={m ? `Dose (${m.unita})` : 'Dose'} valore={dose} cambia={setDose} numerico obbligatorio aiuto="Se mattina e sera sono diverse, crea due terapie." />
        <Scelta nome="Frequenza" valore={tipo} cambia={setTipo} voci={TIPI} />
        {tipo === 'settimana' && (
          <fieldset>
            <legend>Giorni</legend>
            {GIORNI.map((nome, i) => (
              <label key={nome} class="spunta">
                <input type="checkbox" checked={giorni.includes(i + 1)} onChange={() => setGiorni(giorni.includes(i + 1) ? giorni.filter((g) => g !== i + 1) : [...giorni, i + 1])} /> {nome}
              </label>
            ))}
          </fieldset>
        )}
        {tipo === 'alterni' && <Testo nome="Primo giorno" tipo="date" valore={dal} cambia={setDal} obbligatorio aiuto="Da qui si conta un giorno sì e uno no." />}
        {tipo === 'mese' && <Testo nome="Giorno del mese" tipo="number" valore={giorno} cambia={setGiorno} obbligatorio aiuto="Se il mese è più corto, vale il suo ultimo giorno." />}
        {tipo === 'ore' && (
          <>
            <Testo nome="Ogni quante ore" tipo="number" valore={ore} cambia={setOre} obbligatorio />
            <Testo nome={vecchia ? 'Prima dose della versione nuova' : 'Prima dose'} tipo="datetime-local" valore={prima} cambia={setPrima} obbligatorio />
            <Scelta nome="Contare le ore da" valore={conta} cambia={setConta} voci={[['previsto', "Orario previsto: i ritardi non spostano le dosi"], ['effettivo', "Orario effettivo: si conta da quando la prendi"]]} />
          </>
        )}
        {tipo !== '' && tipo !== 'ore' && tipo !== 'bisogno' && (
          <fieldset>
            <legend>Orari</legend>
            {orari.map((o, i) => (
              <div class="riga" key={i}>
                <input type="time" aria-label={`Orario ${i + 1}`} required value={o} onInput={(e) => setOrari(orari.map((x, j) => (j === i ? e.currentTarget.value : x)))} />
                {orari.length > 1 && <button type="button" class="secondario" aria-label={`Togli orario ${i + 1}`} onClick={() => setOrari(orari.filter((_, j) => j !== i))}>Togli</button>}
              </div>
            ))}
            <button type="button" class="secondario" onClick={() => setOrari([...orari, ''])}>Aggiungi orario</button>
          </fieldset>
        )}
        {tipo !== 'ore' && <Testo nome={vecchia ? 'Le modifiche valgono dal' : 'Inizio'} tipo="date" valore={inizio} cambia={setInizio} obbligatorio aiuto="Se è oggi, vale da questo momento." />}
        <Testo nome="Ultimo giorno (facoltativo)" tipo="date" valore={fine} cambia={setFine} />
        {prossime.length > 0 && (
          <div>
            <h2>Controlla le prossime dosi</h2>
            <ul id="anteprima">{prossime.map((p) => <li key={p}>{GIORNI[(new Date(`${dataDi(p)}T12:00Z`).getUTCDay() + 6) % 7]} {quando(p, '')}</li>)}</ul>
            {tipo === 'ore' && conta === 'effettivo' && <small>Se le prendi in orario.</small>}
          </div>
        )}
        {giaSegnate.length > 0 && <p class="attenzione">! La dose delle {quando(giaSegnate[0]!.previsto, oggi)} è già segnata: per non ripeterla, fai valere le modifiche da dopo.</p>}
        <button type="submit">Salva terapia</button>
      </form>
    </Pagina>
  );
}
