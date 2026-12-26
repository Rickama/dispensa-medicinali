import { useState } from 'preact/hooks';
import { eliminaProfilo, salvaProfilo, segnaBackup, sostituisciTutto } from '../dati/archivio';
import { creaBackup, leggiBackup } from '../dominio/backup';
import { dataDi, oraDi } from '../dominio/tempo';
import type { Dati, Profilo } from '../dominio/tipi';
import elenco from '../scansione/aifa.json';
import { dataBreve, nuovoId, Pagina, perNome, Scelta, Testo, useApp, vai } from './comuni';

const quanti = (n: number, uno: string, molti: string) => `${n} ${n === 1 ? uno : molti}`;
const riassunto = (d: Dati) =>
  [quanti(d.profili.length, 'profilo', 'profili'), quanti(d.medicinali.length, 'medicinale', 'medicinali'), quanti(d.terapie.length, 'terapia', 'terapie'), quanti(d.dosi.length, 'dose segnata', 'dosi segnate')].join(', ');

function Backup() {
  const { dati, avvisa, esegui } = useApp();
  const [scelto, setScelto] = useState<{ dati: Dati; creato: number } | null>(null);
  const { ultimoBackup, ...soloDati } = dati;

  const esporta = () => esegui(async () => {
    const adesso = Date.now();
    const file = new File([creaBackup(soloDati, adesso)], `armadietto-${dataDi(adesso)}.backup.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (errore) {
        // Condivisione chiusa dall'utente: il backup non è stato fatto.
        if (errore instanceof DOMException && errore.name === 'AbortError') return;
        throw errore;
      }
    } else {
      const collegamento = document.createElement('a');
      collegamento.href = URL.createObjectURL(file);
      collegamento.download = file.name;
      collegamento.click();
      setTimeout(() => URL.revokeObjectURL(collegamento.href), 60_000);
    }
    await segnaBackup(adesso);
    avvisa('Backup esportato. Controlla che il file sia dove lo hai salvato.');
  });

  const apri = async (campo: HTMLInputElement) => {
    const file = campo.files?.[0];
    if (!file) return;
    const esito = leggiBackup(await file.text());
    campo.value = '';
    if ('errore' in esito) {
      setScelto(null);
      return avvisa(esito.errore, true);
    }
    setScelto(esito);
  };

  const sostituisci = async () => {
    if (!scelto || !confirm('Sostituire tutti i dati di questo telefono con quelli del backup? Non si può annullare.')) return;
    if (await esegui(() => sostituisciTutto(scelto.dati, scelto.creato))) {
      setScelto(null);
      avvisa('Backup importato.');
    }
  };

  return (
    <section>
      <h2>Backup</h2>
      <p>Il file contiene dati sanitari non cifrati: conservalo in un posto privato.</p>
      <p>Ultimo backup: {ultimoBackup === null ? 'mai' : `${dataBreve(dataDi(ultimoBackup))} alle ${oraDi(ultimoBackup)}`}</p>
      <button type="button" onClick={esporta}>Esporta i dati</button>
      <label for="importa">Importa un backup</label>
      <input id="importa" type="file" accept=".json,application/json" onChange={(e) => void apri(e.currentTarget)} />
      {scelto && (
        <div class="scheda">
          <p><strong>Backup del {dataBreve(dataDi(scelto.creato))} alle {oraDi(scelto.creato)}</strong>: {riassunto(scelto.dati)}.</p>
          <p class="attenzione">! Sostituisce tutti i dati attuali: {riassunto(soloDati)}. Se ti servono, esportali prima.</p>
          <div class="riga">
            <button type="button" onClick={sostituisci}>Sostituisci i dati</button>
            <button type="button" class="secondario" onClick={() => setScelto(null)}>Lascia tutto com'è</button>
          </div>
        </div>
      )}
    </section>
  );
}

export function Altro() {
  const { dati } = useApp();
  return (
    <>
      <header><h1>Altro</h1></header>
      <section>
        <h2>Profili</h2>
        <ul>
          {[...dati.profili].sort(perNome).map((p) => (
            <li key={p.id} style={{ borderLeft: `6px solid ${p.colore}`, paddingLeft: '0.7rem' }}><a href={`#/profilo/${p.id}`}>{p.nome}</a> · {p.tipo}</li>
          ))}
        </ul>
        <button type="button" onClick={() => vai('profilo/nuovo')}>Nuovo profilo</button>
      </section>
      <section>
        <h2>Storico</h2>
        <a href="#/storico">Vedi le dosi dei giorni passati</a>
      </section>
      <Backup />
      <section>
        <h2>Notifiche</h2>
        <a href="#/notifiche">Promemoria e notifiche</a>
      </section>
      <section>
        <h2>Elenco dei medicinali</h2>
        <p>
          Nomi e principi attivi vengono dagli open data dell'<a href="https://www.aifa.gov.it/web/guest/liste-dei-farmaci" target="_blank" rel="noreferrer">AIFA</a>, con licenza CC-BY 4.0, ridotti ai campi usati dall'app.
          Elenco del {dataBreve(elenco.data)}: i medicinali più recenti possono mancare.
        </p>
      </section>
    </>
  );
}

const COLORI: [string, string][] = [['#b23c17', 'Rosso'], ['#1f6f8b', 'Blu'], ['#3f7d3a', 'Verde'], ['#8a5a00', 'Ocra'], ['#7a3e9d', 'Viola'], ['#b0306a', 'Rosa']];

export function ModuloProfilo({ id }: { id: string }) {
  const { dati, avvisa, esegui } = useApp();
  const p = dati.profili.find((x) => x.id === id);
  const [nome, setNome] = useState(p?.nome ?? '');
  const [tipo, setTipo] = useState<Profilo['tipo'] | ''>(p?.tipo ?? '');
  const [colore, setColore] = useState(p?.colore ?? COLORI[dati.profili.length % COLORI.length]![0]);
  async function salva(e: Event) {
    e.preventDefault();
    if (!nome.trim() || !tipo) return avvisa('Completa nome e tipo.', true);
    if (await esegui(() => salvaProfilo({ id: p?.id ?? nuovoId(), nome: nome.trim(), tipo, colore }))) vai('altro');
  }
  const elimina = async () => {
    const sue = new Set(dati.terapie.filter((t) => t.profilo === id).map((t) => t.id));
    const dosi = dati.dosi.filter((d) => sue.has(d.terapia)).length;
    const serie = new Set(dati.terapie.filter((t) => sue.has(t.id)).map((t) => t.serie)).size;
    if (!confirm(`Eliminare ${p!.nome}? Si cancellano anche ${quanti(serie, 'terapia', 'terapie')} e ${quanti(dosi, 'dose segnata', 'dosi segnate')}. Non si può annullare. Le scorte non cambiano.`)) return;
    if (await esegui(() => eliminaProfilo(id))) vai('altro');
  };
  if (id !== 'nuovo' && !p) return <Pagina titolo="Profilo" indietro="altro"><p>Questo profilo non esiste più.</p></Pagina>;
  return (
    <Pagina titolo={p ? 'Modifica profilo' : 'Nuovo profilo'} indietro="altro">
      <form class="scheda" onSubmit={salva}>
        <Testo nome="Nome" valore={nome} cambia={setNome} obbligatorio />
        <Scelta nome="Tipo" valore={tipo} cambia={setTipo} voci={[['persona', 'Persona'], ['animale', 'Animale']]} />
        <Scelta nome="Colore" valore={colore} cambia={setColore} voci={COLORI} />
        <button type="submit">Salva profilo</button>
        {p && <button type="button" class="secondario" onClick={elimina}>Elimina profilo</button>}
      </form>
    </Pagina>
  );
}
