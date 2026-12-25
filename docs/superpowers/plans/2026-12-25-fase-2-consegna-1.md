# Fase 2, consegna 1: piano di lavoro

> **Per chi esegue:** usare superpowers:executing-plans, un compito alla volta. Ogni compito segue il ciclo test che fallisce, codice, test che passa, commit.

**Obiettivo:** app utilizzabile ogni giorno, anche offline, con profili, medicinali, terapie, Oggi, scorte e backup.

**Architettura:** regole pure in `src/dominio/`, che ricevono sempre l'istante attuale come parametro. `src/dati/` applica quelle regole dentro transazioni IndexedDB. Le schermate Preact leggono tutti i dati in memoria e li ricaricano dopo ogni modifica.

**Strumenti:** TypeScript, Vite, Preact, `idb`, `temporal-polyfill`, Vitest, Playwright.

**Progetto:** `docs/superpowers/specs/2026-12-25-fase-2-base-design.md`

## Vincoli generali
- Nessuna dipendenza oltre a `preact`, `idb`, `temporal-polyfill`.
- Fuso Europe/Rome sempre. Quantità in millesimi interi. Testi in italiano.
- Dose e orari partono vuoti: nessun dosaggio proposto.
- Server invariato. Nessun push né pubblicazione. Solo dati inventati nei test.

## Casi da non dimenticare
1. App lasciata aperta oltre la mezzanotte: Oggi passa al giorno nuovo (compito 3 e 7).
2. Annullare o correggere una dose quando la successiva, contata dall'orario effettivo, è già registrata: rifiutato con spiegazione (compito 5).
3. Medicinale senza conteggio della scorta: la dose si segna senza avvisi di quantità (compito 5).
4. Dose di ieri segnata oggi: resta visibile, quindi annullabile (compito 3).
5. Backup con riferimenti rotti o numeri non interi: rifiutato, dati intatti (compito 4 e 7).

## Compito 1: tempo e quantità
**File:** `src/dominio/tempo.ts`, `src/dominio/quantita.ts`, test in `test/dominio/`.
**Produce:**
- `istante(data: string, ora: string): number`, `dataDi(ms): string` (`AAAA-MM-GG`), `oraDi(ms): string` (`HH:MM`)
- `piuGiorni(data, n): string`, `giorniTra(a, b): number`, `giornoSettimana(data): number` (1 lunedì, 7 domenica), `fineMese(mese: 'AAAA-MM'): string`
- `leggiQuantita(testo): number | null`, `scriviQuantita(millesimi): string`

**Test:** `istante('2027-03-28','02:30')` = `istante('2027-03-28','03:00')` = 01:00 UTC; `istante('2026-10-25','02:30')` = 00:30 UTC; `fineMese('2028-02')` = `2028-02-29`; `'0,5'` → 500, `'1.25'` → 1250, `'0'`, `'-1'`, `'1,2345'`, `'abc'` → null; 500 → `'0,5'`.

## Compito 2: terapie e dosi previste
**File:** `src/dominio/tipi.ts`, `src/dominio/terapie.ts`.
**Produce:**
- `Frequenza`: `giornaliera {orari}`, `settimana {giorni, orari}`, `alterni {dal, orari}`, `mese {giorno, orari}`, `ore {ore, prima, conta: 'previsto' | 'effettivo'}`, `bisogno`
- `Terapia {id, serie, profilo, medicinale, dose, frequenza, da, a}`: `a` è l'istante escluso, o null
- `Dose {id, terapia, numero, previsto, effettivo, segnata, stato, rimandata, quantita, scarichi, mancante}`
- `dosiPreviste(t, registrate, da, a): Prevista[]` con `Prevista {id, numero, previsto}`
- `doseAperta(t, registrate): Prevista | null`, solo per `conta: 'effettivo'`
- `prossimeDosi(t, adesso, quante): number[]`, per l'anteprima

**Test:** ogni frequenza; 31 del mese in aprile e febbraio; alterni a cavallo dell'anno; ogni 8 ore attraverso i due cambi dell'ora (ore reali); effettivo con dose presa in ritardo e saltata; fine esclusa; identificativi stabili.

## Compito 3: Oggi
**File:** `src/dominio/oggi.ts`.
**Produce:** `dosiDiOggi(terapie, dosi, adesso): VoceOggi[]` con `VoceOggi {prevista, terapia, orario, stato, registrata, prima}`; `orarioRinviato(orario, adesso): number`.
**Test:** dose di ieri non segnata in `prima`; dose di ieri segnata oggi ancora visibile; due giorni fa assente, ma presente se rimandata e aperta; dose presa in anticipo visibile dopo la chiusura della terapia; aperta "effettivo" vecchia sempre visibile.

## Compito 4: scorte, scadenze e backup
**File:** `src/dominio/scorte.ts`, `src/dominio/backup.ts`.
**Produce:**
- `statoScadenza(scadenza, oggi): 'scaduta' | 'entro7' | 'entro30' | 'valida'`
- `scala(confezioni, quantita, oggi): {scarichi, mancante}`, `scortaValida(confezioni, oggi): number`
- `scortaFinisce(confezioni, terapie, dosi, adesso): string | null`, la prima data scoperta entro 7 giorni
- `creaBackup(dati, adesso): string`, `leggiBackup(testo): {dati, creato} | {errore}`

**Test:** valida nel giorno di scadenza e scaduta dal successivo; ordine per scadenza; scalo su due confezioni; scaduta e rimossa mai usate; confezione che scade durante la settimana; backup identico dopo andata e ritorno; versione futura, JSON rotto, riferimento mancante e quantità decimale rifiutati.

## Compito 5: database
**File:** `src/dati/archivio.ts`.
**Produce:** `leggiTutto()`, `segna(terapia, prevista, stato, adesso)`, `segnaAlBisogno(terapia, adesso)`, `annulla(id)`, `correggiOra(id, effettivo, adesso)`, `rimanda(terapia, prevista, orario)`, `salva(archivio, valore)`, `modificaTerapia(vecchia, nuova)`, `eliminaProfilo(id)`, `eliminaMedicinale(id)`, `sostituisciTutto(dati)`.
Ogni operazione è una sola transazione che rilegge lo stato prima di scrivere.
**Test:** nel browser, con il compito 7.

## Compito 6: pagina di prova separata
**File:** `index.html` → `prova.html`, `src/main.ts` → `src/prova.ts`, `src/sw.ts`, `vite.config.ts`, `test/browser/prova.spec.ts` (solo indirizzo `/prova`).
**Test:** i 5 della fase 1, anche offline su `/prova`.

## Compito 7: schermate
**File:** `index.html`, `src/app.tsx`, `src/schermate/{Oggi,Terapie,Inventario,Altro,comuni}.tsx`, `src/stile.css`, `test/browser/base.spec.ts`.
Navigazione con `location.hash`, così funziona il gesto "indietro".
**Test nel browser:** percorso da profilo a dose presa; doppio tocco scala una volta; annullo ripristina; confezione scaduta mai scalata; oltre la mezzanotte; annullo rifiutato con dose successiva registrata; apertura offline; backup esportato e reimportato identico; backup non valido senza modifiche.

## Chiusura
Tutti i test, controllo dei tipi, build, rilettura delle differenze, aggiornamento di `SPEC.md` (stato).
