/** Campi di medicinale e confezione: gli stessi per l'inserimento a mano e dopo una scansione. */
import { useState } from 'preact/hooks';
import { leggiQuantita, scriviQuantita } from '../dominio/quantita';
import { dataDi, fineMese } from '../dominio/tempo';
import type { Categoria, Confezione, Medicinale } from '../dominio/tipi';
import { type Cosa, Scritta } from '../scansione/Scritta';
import { nuovoId, Scelta, Testo, useApp } from './comuni';

const UNITA = ['compresse', 'capsule', 'bustine', 'fiale', 'ml', 'gocce', 'applicazioni'];
export const CATEGORIE: [Categoria, string][] = [['farmaco', 'Farmaco'], ['integratore', 'Integratore'], ['veterinario', 'Veterinario']];
export const DAL_CODICE = 'Letto dal codice: controlla.';
const DALLA_FOTO = 'Letto dalla foto: controlla.';

function Fotografa({ cosa, letto }: { cosa: Cosa; letto: (valore: string) => void }) {
  const { adesso } = useApp();
  const [aperta, setAperta] = useState(false);
  return (
    <>
      <button type="button" class="secondario" onClick={() => setAperta(true)}>{cosa === 'nome' ? 'Fotografa il nome' : 'Fotografa la scadenza'}</button>
      {aperta && <Scritta cosa={cosa} oggi={dataDi(adesso)} chiudi={() => setAperta(false)} scelto={(valore) => { setAperta(false); letto(valore); }} />}
    </>
  );
}

/** `leggi` restituisce il medicinale, oppure il testo dell'errore da mostrare. */
export function useCampiMedicinale(m: Partial<Medicinale>, { inUso = false, dalCodice = false } = {}) {
  const [id] = useState(() => m.id ?? nuovoId());
  const [nome, setNome] = useState(m.nome ?? '');
  const [nomeFoto, setNomeFoto] = useState('');
  const [principio, setPrincipio] = useState(m.principio ?? '');
  const [scopo, setScopo] = useState(m.scopo ?? '');
  const [categoria, setCategoria] = useState<Categoria | ''>(m.categoria ?? '');
  const [forma, setForma] = useState(m.forma ?? '');
  const libera = m.unita !== undefined && !UNITA.includes(m.unita);
  const [unita, setUnita] = useState(libera ? 'altro' : (m.unita ?? ''));
  const [altra, setAltra] = useState(libera ? m.unita! : '');
  const [contaScorta, setContaScorta] = useState(m.contaScorta ?? true);
  const [soglia, setSoglia] = useState(m.soglia != null ? scriviQuantita(m.soglia) : '');
  const [note, setNote] = useState(m.note ?? '');
  const misura = (unita === 'altro' ? altra : unita).trim();
  const nota = (valore: string | undefined) => (dalCodice && valore ? DAL_CODICE : undefined);

  function leggi(): Medicinale | string {
    const minimo = soglia.trim() ? leggiQuantita(soglia, true) : null;
    if (!nome.trim() || !categoria || !misura) return 'Completa nome, categoria e unità.';
    if (soglia.trim() && minimo === null) return 'La soglia deve essere un numero, per esempio 5.';
    return {
      id, nome: nome.trim(), principio: principio.trim(), scopo: scopo.trim(), categoria, note: note.trim(), forma: forma.trim(),
      unita: misura, contaScorta, aic: m.aic ?? '', soglia: minimo, archiviato: m.archiviato ?? false,
    };
  }
  const campi = (
    <>
      <Testo nome="Nome" valore={nome} cambia={setNome} obbligatorio aiuto={nomeFoto && nome === nomeFoto ? DALLA_FOTO : nota(m.nome)} />
      {!m.nome && <Fotografa cosa="nome" letto={(n) => { setNome(n); setNomeFoto(n); }} />}
      <Scelta nome="Categoria" valore={categoria} cambia={setCategoria} voci={CATEGORIE} />
      <Scelta nome="Unità" valore={unita} cambia={setUnita} bloccata={inUso} voci={[...UNITA.map((u): [string, string] => [u, u]), ['altro', 'altro…']]}
        aiuto={inUso ? "Non si può cambiare: ci sono già terapie o confezioni." : 'Vale per le dosi e per le confezioni: non ci sono conversioni.'} />
      {unita === 'altro' && !inUso && <Testo nome="Quale unità" valore={altra} cambia={setAltra} obbligatorio />}
      <label class="spunta"><input type="checkbox" checked={contaScorta} onChange={(e) => setContaScorta(e.currentTarget.checked)} /> Conta la scorta</label>
      {contaScorta && <Testo nome="Soglia di avviso al bisogno (facoltativa)" valore={soglia} cambia={setSoglia} numerico aiuto="Avvisa quando la scorta arriva a questa quantità, solo per le terapie al bisogno." />}
      <Testo nome="Principio attivo (facoltativo)" valore={principio} cambia={setPrincipio} aiuto={nota(m.principio)} />
      <Testo nome="A cosa serve (facoltativo)" valore={scopo} cambia={setScopo} />
      <Testo nome="Forma (facoltativa)" valore={forma} cambia={setForma} aiuto={nota(m.forma)} />
      <Testo nome="Note (facoltative)" valore={note} cambia={setNote} aiuto={nota(m.note)} />
    </>
  );
  return { campi, leggi, unita: misura, contaScorta };
}

export function useCampiConfezione(c: Partial<Confezione>, { unita, contaScorta }: { unita: string; contaScorta: boolean }, dalCodice = false) {
  const [id] = useState(() => c.id ?? nuovoId());
  const esistente = c.id !== undefined;
  const [soloMese, setSoloMese] = useState(!c.scadenza);
  const [scadenza, setScadenza] = useState(c.scadenza ?? '');
  const [scadenzaFoto, setScadenzaFoto] = useState('');
  const [quantita, setQuantita] = useState(c.residua != null ? scriviQuantita(c.residua) : '');
  const [lotto, setLotto] = useState(c.lotto ?? '');
  const completa = (soloMese ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(scadenza);
  const giorno = completa ? (soloMese ? fineMese(scadenza) : scadenza) : '';

  function leggi(medicinale: string): Confezione | string {
    if (!giorno) return 'Scrivi la scadenza.';
    const numero = contaScorta ? leggiQuantita(quantita, esistente) : (c.residua ?? null);
    if (contaScorta && numero === null) return 'Scrivi la quantità come numero, per esempio 20 oppure 7,5.';
    return { id, medicinale, scadenza: giorno, lotto: lotto.trim(), iniziale: c.iniziale ?? numero, residua: numero, rimossa: false };
  }
  const aiutoMese = soloMese ? "Vale fino all'ultimo giorno del mese. Formato: AAAA-MM." : undefined;
  const campi = (
    <>
      <Testo nome={soloMese ? 'Scadenza (mese e anno)' : 'Scadenza (giorno)'} tipo={soloMese ? 'month' : 'date'} valore={scadenza} cambia={setScadenza} obbligatorio
        aiuto={scadenzaFoto && scadenza === scadenzaFoto ? DALLA_FOTO : dalCodice && c.scadenza && !soloMese ? DAL_CODICE : aiutoMese} />
      {!c.scadenza && <Fotografa cosa="scadenza" letto={(s) => { setSoloMese(s.length === 7); setScadenza(s); setScadenzaFoto(s); }} />}
      <label class="spunta"><input type="checkbox" checked={!soloMese} onChange={(e) => { setSoloMese(!e.currentTarget.checked); setScadenza(''); }} /> È indicato anche il giorno</label>
      {contaScorta && <Testo nome={`Quantità ${esistente ? 'residua ' : ''}(${unita || 'unità da scegliere'})`} valore={quantita} cambia={setQuantita} numerico obbligatorio />}
      <Testo nome="Lotto (facoltativo)" valore={lotto} cambia={setLotto} aiuto={dalCodice && c.lotto ? DAL_CODICE : undefined} />
    </>
  );
  return { campi, leggi, giorno };
}
