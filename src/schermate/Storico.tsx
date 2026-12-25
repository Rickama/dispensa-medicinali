import { useState } from 'preact/hooks';
import { dosiDelGiorno } from '../dominio/oggi';
import { dataDi, piuGiorni } from '../dominio/tempo';
import { formatoGiorno, Pagina, perNome, Scelta, Testo, useApp } from './comuni';
import { Riga } from './Oggi';

export function Storico() {
  const { dati, adesso } = useApp();
  const oggi = dataDi(adesso);
  const [giorno, setGiorno] = useState(oggi);
  const [profilo, setProfilo] = useState('tutti');
  const profili = [...dati.profili].sort(perNome);
  const vai = (data: string) => data && setGiorno(data > oggi ? oggi : data);
  const voci = dosiDelGiorno(dati.terapie, dati.dosi, giorno).filter((v) => profilo === 'tutti' || v.terapia.profilo === profilo);
  return (
    <Pagina titolo="Storico" indietro="oggi">
      <div class="scheda">
        <Testo nome="Giorno" tipo="date" valore={giorno} cambia={vai} />
        <div class="riga">
          <button type="button" class="secondario" onClick={() => vai(piuGiorni(giorno, -1))}>‹ Prima</button>
          <button type="button" class="secondario" disabled={giorno >= oggi} onClick={() => vai(piuGiorni(giorno, 1))}>Dopo ›</button>
        </div>
        {profili.length > 1 && <Scelta nome="Profilo" valore={profilo} cambia={setProfilo} voci={[['tutti', 'Tutti'], ...profili.map((p): [string, string] => [p.id, p.nome])]} />}
      </div>
      <section>
        <h2>{formatoGiorno(giorno)}</h2>
        {voci.length === 0
          ? <p>Nessuna dose in questo giorno.</p>
          : <ul>{voci.map((v) => <Riga key={v.prevista.id} voce={v} giorno={giorno} profilo={profili.find((p) => p.id === v.terapia.profilo)} />)}</ul>}
      </section>
    </Pagina>
  );
}
