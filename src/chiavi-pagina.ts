import { casuale, generaChiavePush } from './chiavi';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function avvisa(testo: string, errore = false): void {
  el('avviso').textContent = testo;
  el('avviso').classList.toggle('errore', errore);
  el('avviso').hidden = false;
}

el('genera').addEventListener('click', async () => {
  try {
    el<HTMLTextAreaElement>('valore-codice').value = casuale(18);
    el<HTMLTextAreaElement>('valore-chiave').value = await generaChiavePush();
    el('valori').hidden = false;
  } catch {
    avvisa('Generazione non riuscita su questo browser.', true);
  }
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
