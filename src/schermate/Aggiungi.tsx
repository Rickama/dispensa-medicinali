/** Dalla scansione al salvataggio: tutto ciò che è stato letto passa da un modulo da confermare. */
import { useLayoutEffect, useState } from 'preact/hooks';
import { salvaInsieme } from '../dati/archivio';
import { simili, type VoceAifa } from '../dominio/aifa';
import { aicValido, type DatiCodice } from '../dominio/codici';
import { stessoLotto } from '../dominio/inventario';
import { dataDi } from '../dominio/tempo';
import type { Medicinale } from '../dominio/tipi';
import { cercaNellElenco } from '../scansione/file';
import { Scansione } from '../scansione/Scansione';
import { useCampiConfezione, useCampiMedicinale } from './campi';
import { dataBreve, perNome, Scelta, useApp, vai } from './comuni';

interface Trovato {
  codice: DatiCodice;
  voce: VoceAifa | null;
  /** Perché nome e principio attivo mancano. */
  nota: string;
}

async function cerca(codice: DatiCodice): Promise<Trovato> {
  if (!codice.aic) return { codice, voce: null, nota: 'Il codice non contiene il nome: scrivilo tu.' };
  try {
    const voce = await cercaNellElenco(codice.aic);
    if (voce) return { codice, voce, nota: '' };
    const valido = aicValido(codice.aic);
    return { codice: valido ? codice : { ...codice, aic: '' }, voce, nota: "Questo medicinale non è nell'elenco AIFA dell'app: scrivi tu il nome." };
  } catch {
    return { codice: aicValido(codice.aic) ? codice : { ...codice, aic: '' }, voce: null, nota: "L'elenco dei medicinali non è ancora sul telefono e serve la rete: per ora scrivi tu il nome." };
  }
}

interface Uscite {
  /** Presente se la scansione parte dal dettaglio di un medicinale. */
  medicinale?: Medicinale;
  aMano: () => void;
  chiudi: () => void;
}

export function Aggiungi({ medicinale, aMano, chiudi }: Uscite) {
  const [trovato, setTrovato] = useState<Trovato | null>(null);
  const [cercando, setCercando] = useState(false);
  if (trovato) return <Conferma trovato={trovato} medicinale={medicinale} chiudi={chiudi} />;
  if (cercando) return <p role="status">Cerco il medicinale…</p>;
  return <Scansione aMano={aMano} chiudi={chiudi} letto={(codice) => { setCercando(true); void cerca(codice).then(setTrovato); }} />;
}

const NUOVO = 'nuovo';

function Conferma({ trovato: { codice, voce, nota }, medicinale, chiudi }: { trovato: Trovato; medicinale?: Medicinale; chiudi: () => void }) {
  const { dati, adesso, avvisa, esegui } = useApp();
  useLayoutEffect(() => scrollTo(0, 0), []);
  const conAic = codice.aic ? dati.medicinali.find((m) => m.aic === codice.aic) : undefined;
  const attivi = dati.medicinali.filter((m) => !m.archiviato);
  const uguali = stessoLotto(dati.confezioni, codice);
  const conLotto = attivi.filter((m) => uguali.some((c) => c.medicinale === m.id));
  const quante = dati.confezioni.filter((c) => c.medicinale === conAic?.id && !c.rimossa).length;
  const parenti = [...new Set([...conLotto, ...(voce ? simili(attivi, voce.nome) : [])])];
  // Senza una corrispondenza certa, e con medicinali presenti che potrebbero essere lo stesso, sceglie l'utente.
  const incerto = parenti.length > 0 || (!voce && attivi.length > 0);
  const [scelta, setScelta] = useState((medicinale ?? conAic)?.id ?? (incerto ? '' : NUOVO));
  const [stesso, setStesso] = useState(false);
  const esistente = dati.medicinali.find((m) => m.id === scelta);
  const nuovo = useCampiMedicinale(
    { aic: codice.aic, ...(codice.aic && { categoria: 'farmaco' as const }), ...(voce && { nome: voce.nome, principio: voce.principio, forma: voce.forma, note: voce.descrizione }) },
    { dalCodice: true },
  );
  const confezione = useCampiConfezione({ scadenza: codice.scadenza, lotto: codice.lotto }, esistente ?? nuovo, true);

  const etichetta = (m: Medicinale) => `${m.nome}${m.note ? ` (${m.note.slice(0, 60)})` : ''}${m.archiviato ? ', archiviato' : ''}`;
  const altri = dati.medicinali.filter((m) => (!m.archiviato || m.id === conAic?.id) && !parenti.includes(m)).sort(perNome);
  const voci: [string, string][] = [[NUOVO, 'Un medicinale nuovo'], ...[...parenti, ...altri].map((m): [string, string] => [m.id, etichetta(m)])];
  const diverso = esistente !== undefined && codice.aic !== '' && esistente.aic !== '' && esistente.aic !== codice.aic;
  const senzaCodice = esistente !== undefined && codice.aic !== '' && esistente.aic === '';

  async function salva(e: Event) {
    e.preventDefault();
    if (!scelta) return avvisa('Scegli a quale medicinale aggiungere la confezione.', true);
    let daSalvare: Medicinale | null = null;
    if (!esistente) {
      const letto = nuovo.leggi();
      if (typeof letto === 'string') return avvisa(letto, true);
      daSalvare = letto;
    } else if (esistente.archiviato || (senzaCodice && stesso)) {
      daSalvare = { ...esistente, archiviato: false, aic: senzaCodice && stesso ? codice.aic : esistente.aic };
    }
    const id = esistente?.id ?? daSalvare!.id;
    const pronta = confezione.leggi(id);
    if (typeof pronta === 'string') return avvisa(pronta, true);
    if (!(await esegui(() => salvaInsieme(daSalvare, pronta)))) return;
    chiudi();
    vai(`medicinale/${id}`);
  }
  return (
    <>
      <header><h1>Controlla e salva</h1></header>
      <section>
        {voce && <p>Letto dal codice: <strong>{voce.nome}</strong>, {voce.descrizione}</p>}
        {conAic && <p><strong>Già nel tuo inventario: {conAic.nome}</strong>, {quante === 1 ? '1 confezione' : `${quante} confezioni`}. Salvando ne aggiungi un'altra.</p>}
        {conLotto.length > 0 && <p class="attenzione">! Hai già una confezione di {conLotto.map((m) => m.nome).join(', ')} con lo stesso lotto e la stessa scadenza. Se è la stessa scatola tocca Annulla.</p>}
        {nota && <p class="nota">{nota}</p>}
        <p class="nota">Confronta ogni dato con la scatola. Finché non tocchi Salva non viene registrato nulla.</p>
      </section>
      <form class="scheda" onSubmit={salva}>
        {voci.length > 1 && (
          <Scelta nome="Aggiungi a" valore={scelta} cambia={setScelta} voci={voci}
            aiuto={scelta ? undefined : 'Un medicinale con lo stesso nome può avere un altro dosaggio: controlla prima di scegliere.'} />
        )}
        {diverso && <p class="attenzione">! Il codice letto è diverso da quello di {esistente.nome}: potrebbe essere un altro dosaggio o un'altra confezione.</p>}
        {senzaCodice && <label class="spunta"><input type="checkbox" checked={stesso} onChange={(e) => setStesso(e.currentTarget.checked)} /> È proprio questo medicinale: ricorda il codice</label>}
        {scelta === NUOVO && nuovo.campi}
        {scelta !== '' && (
          <>
            <h2>Confezione</h2>
            {confezione.campi}
            {confezione.giorno !== '' && confezione.giorno < dataDi(adesso) && <p class="attenzione">! Questa confezione è scaduta il {dataBreve(confezione.giorno)}.</p>}
          </>
        )}
        <div class="riga">
          <button type="submit">Salva</button>
          <button type="button" class="secondario" onClick={chiudi}>Annulla</button>
        </div>
      </form>
    </>
  );
}
