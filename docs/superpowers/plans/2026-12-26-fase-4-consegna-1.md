# Fase 4, consegna 1: scansione dei codici. Piano

> Esecuzione: nella sessione, un compito alla volta, test prima del codice.

**Obiettivo:** aggiungere una confezione inquadrando il Data Matrix o il bollino, con conferma dell'utente.

**Architettura:** regole pure in `src/dominio/`, lettura e fotocamera in `src/scansione/`, modulo di conferma in `src/schermate/`. Lettore ed elenco AIFA sono file separati, scaricati alla prima scansione e tenuti in una cache propria.

**Progetto:** `docs/superpowers/specs/2026-12-26-fase-4-scansione-design.md`

## Vincoli
- Nulla si salva prima di "Salva". Mai proporre dosi, orari, quantità o unità.
- Nessuna richiesta a servizi esterni. Nessun cambio di schema.
- Nei test solo dati inventati.
- L'indirizzo della pagina non cambia mentre la fotocamera è aperta.

## Casi da tenere d'occhio
1. Codice GS1 troncato o con un campo sconosciuto: si scarta tutto.
2. Stesso nome, dosaggio diverso: nessuna scelta automatica.
3. App aggiornata mentre i file pesanti sono in cache: restano, e le versioni vecchie si tolgono.
4. Scansione aperta senza rete la prima volta: messaggio chiaro e inserimento a mano.
5. Doppio tocco su Salva: una sola confezione.

## Compiti
- [x] **1. Codici** `src/dominio/codici.ts`, `test/dominio/codici.test.ts`
  - `leggiGs1(testo): DatiCodice | null`, `leggiBollino(testo): DatiCodice | null`, `aicValido(aic): boolean`
  - `DatiCodice { scadenza: string; lotto: string; aic: string }`, stringhe vuote se mancano
- [x] **2. Elenco AIFA** `strumenti/riduci-aifa.mjs`, `src/scansione/aifa.bin`, `src/scansione/aifa.json`, `src/dominio/aifa.ts`, `test/dominio/aifa.test.ts`
  - `cercaAic(elenco: Uint8Array, aic): VoceAifa | null`, `VoceAifa { aic, nome, descrizione, forma, principio }`
  - `simili(medicinali, nome): Medicinale[]`
- [x] **3. Lettore** `src/scansione/lettore.ts`, `src/scansione/file.ts`, `test/scansione/lettore.test.ts`
  - `prepara(binario)`, `leggiImmagine(immagine): Promise<Lettura>`, con `Lettura = DatiCodice | 'inutile' | null`
  - test su immagini di codici generate, anche ruotate
- [x] **4. Fotocamera** `src/scansione/Scansione.tsx`: finestra sopra la schermata, foto di riserva, inserimento a mano
- [x] **5. Conferma** `src/schermate/Aggiungi.tsx`, `src/schermate/Inventario.tsx`, `src/dati/archivio.ts`
  - `salvaInsieme(medicinale: Medicinale | null, confezione: Confezione)`, una sola transazione
- [x] **6. Browser** `test/browser/scansione.spec.ts`: percorsi della sezione 6 del progetto
- [x] **7. Verifiche** complete, `SPEC.md`, commit
