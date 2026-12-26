# Fase 4: scansione e foto. Progetto

Data: 26 dicembre 2026. Stato: **approvato dall'utente il 26 dicembre 2026**.

Completa `SPEC.md`, che resta valida. Le scelte di Claude sono segnate con **[scelta]**.

## 1. Scopo

Aggiungere una confezione inquadrandola, invece di scrivere tutto a mano. Serve a fare prima e a non sbagliare la scadenza.

**Sarebbe un fallimento se** l'app salvasse qualcosa senza conferma, riempisse una scadenza sbagliata senza farlo notare, scambiasse due dosaggi dello stesso medicinale, o inviasse foto o codici fuori dal telefono.

**Fuori da questa fase:** proporre dosi, orari o quantità; controllare l'autenticità di una confezione; leggere ricette o foglietti; cercare a mano nell'elenco AIFA; salvare le foto.

## 2. Approcci

| Approccio | Pro | Contro |
|---|---|---|
| **Due consegne: prima i codici, poi le foto (scelto dall'utente)** | La parte più precisa arriva prima, i problemi si isolano | Due giri di prove |
| Tutto insieme | Un solo giro di prove | Attesa più lunga, problemi più difficili da isolare |

## 3. Consegna 1: i codici

### Cosa vede l'utente
1. In Inventario, accanto a "Nuovo medicinale", c'è **Scansiona**. Nel dettaglio di un medicinale c'è **Scansiona confezione**.
2. Si apre la fotocamera con la scritta "Inquadra il codice quadrato o il bollino". Sotto ci sono **Fotografa il codice**, se l'inquadratura non riesce, e **Scrivi a mano**.
3. Letto il codice, la fotocamera si spegne e si apre un modulo unico, già compilato con ciò che è stato trovato.
4. L'utente controlla, completa e tocca **Salva**. Prima di allora non si salva nulla.

| Codice | Cosa contiene | Cosa si compila |
|---|---|---|
| Data Matrix (quadrato) | Scadenza, lotto, codice AIC se presente | Scadenza e lotto; con l'AIC anche nome, principio attivo, forma e categoria "Farmaco" |
| Bollino (Code 32) | Solo il codice AIC | Nome, principio attivo, forma e categoria. La scadenza resta vuota e obbligatoria |
| Altro codice | Niente di utile | Nulla: "Questo codice non contiene dati del medicinale", e si può riprovare o scrivere a mano |

### Regole del modulo
- I campi compilati da un codice portano la nota "letto dal codice: controlla".
- **Quantità e unità le scrive sempre l'utente.** La descrizione ufficiale, per esempio "30 compresse", compare come testo da leggere: l'app non ne ricava numeri. **[scelta]**
- La descrizione ufficiale contiene il dosaggio e finisce nelle note, modificabile, così due dosaggi con lo stesso nome si distinguono. **[scelta]**
- Se la confezione è già scaduta, un avviso lo dice prima del salvataggio. Si può salvare comunque.
- Il numero di serie della confezione si ignora e non si salva.

### Medicinale già presente
- Stesso codice AIC: il modulo propone "Aggiungi una confezione a …". L'utente può scegliere invece un medicinale nuovo.
- Stesso nome ma AIC diverso: potrebbe essere un altro dosaggio. L'app mostra i medicinali simili con le loro note e **non ne sceglie nessuno**. **[scelta]**
- Da "Scansiona confezione" nel dettaglio: se l'AIC letto è diverso da quello del medicinale, un avviso lo dice prima di salvare.
- Un medicinale inserito a mano, senza AIC, lo riceve solo se l'utente conferma che è lo stesso.

### Quando qualcosa manca
- **AIC non trovato nell'elenco** (medicinale ritirato, integratore, veterinario): scadenza e lotto restano, il nome si scrive.
- **Fotocamera negata o non disponibile:** spiegazione, più "Fotografa il codice" e "Scrivi a mano".
- **Senza rete:** funziona se la scansione è già stata aperta una volta con la rete. Altrimenti lo dice e propone l'inserimento a mano.

## 4. Consegna 2: le foto

- Se manca la scadenza, il modulo offre **Fotografa la scadenza**. Se manca il nome, **Fotografa il nome**.
- L'utente inquadra la scritta dentro una cornice. La lettura avviene sul telefono e la foto si scarta subito dopo.
- **Scadenza:** si riconoscono forme come 03/2028, 03/28, 31/03/2028 e MAR 2028. Se le date lette sono più d'una, per esempio produzione e scadenza, l'app le elenca e sceglie l'utente. **[scelta]**
- **Nome:** l'app cerca le parole lette nell'elenco AIFA e propone fino a 5 nomi. Se nessuno va bene, resta il testo letto, da correggere. **[scelta]**
- Una data impossibile o già passata non si compila da sola: si mostra come lettura incerta.
- È la parte meno certa: scritte in rilievo, riflessi e superfici curve possono impedire la lettura. Si prova su almeno 10 confezioni reali dell'utente. Se meno di 7 scadenze risultano giuste, ci si ferma e si decide insieme se tenerla.

## 5. Come è fatto

### Lettura dei codici
- `zxing-wasm`, solo lettore (circa 960 KB prima della compressione), caricato quando si apre la scansione. Di base la libreria scarica quel file da un servizio esterno: qui va servito dall'app stessa, per privacy e uso offline.
- Su iPhone, nelle app aggiunte alla schermata Home, il permesso della fotocamera può essere richiesto di nuovo quando cambia l'indirizzo della pagina ([segnalazione WebKit](https://bugs.webkit.org/show_bug.cgi?id=215884)). L'app usa proprio quel tipo di navigazione: la scansione si apre quindi sopra la schermata, senza cambiare indirizzo.
- La fotocamera si spegne appena si legge un codice, si chiude la scansione o l'app va in secondo piano.

### Interpretazione, in `src/dominio/`
- **Data Matrix GS1:** campi 17 (scadenza, AAMMGG), 10 (lotto), 716 (AIC, 9 cifre in chiaro), più 01 e 21, letti e ignorati. Se la struttura non torna, si scarta tutto invece di tenere valori a metà.
- **Giorno "00":** vale l'ultimo giorno del mese. GS1 non lo ammette più sui medicinali dal 2025, ma le confezioni precedenti restano in giro.
- **Bollino:** 6 caratteri in base 32, da convertire in 9 cifre.
- **Cifra di controllo dell'AIC:** verificata il 26 dicembre 2026 sull'elenco AIFA, torna per 159.833 codici su 159.835. Un codice con la cifra sbagliata si accetta solo se è nell'elenco.

### Elenco AIFA
- Verificato il 26 dicembre 2026: 159.835 confezioni, UTF-8, codici unici di 9 cifre. Con codice, nome, descrizione, forma e principio attivo pesa circa 1,7 MB compresso.
- Lo riduce uno script in `strumenti/`, lanciato a mano. Il risultato si salva nel repository, invece di scaricare 82 MB a ogni pubblicazione: così un guasto del sito AIFA non blocca l'app. **[scelta, cambia SPEC 8]**
- Si scarica alla prima scansione e resta sul telefono anche dopo gli aggiornamenti dell'app, finché non cambia l'elenco.
- In Altro compaiono fonte, licenza CC-BY 4.0 e data dell'elenco.
- La ricerca avviene sul telefono: nessun codice raggiunge il server.

### Foto
- `tesseract.js` con l'italiano, serviti dall'app e caricati solo quando servono. I dati della lingua pesano circa 1,7 MB; il peso del motore si misura all'inizio della consegna 2.

### Dati
- **Nessun cambio di schema:** AIC, lotto, scadenza, forma e note esistono già. I backup restano compatibili.
- Medicinale nuovo e prima confezione si salvano insieme: o entrambi o nessuno.

## 6. Verifiche

**Automatiche**
- Regole: campi GS1 in ordine diverso, separatori, codici incompleti, giorno "00", mesi corti, lettura del bollino, cifra di controllo, AIC assente, date lette dalle foto.
- Lettura vera di immagini di codici generate nei test, con dati inventati.
- Nel browser: codice, modulo, conferma, salvataggio; annullamento senza salvare; medicinale già presente; dosaggio diverso; fotocamera negata; uso offline; nessuna richiesta verso servizi esterni.

**Sui telefoni, solo dell'utente**, su iPhone e Android
- Consegna 1: una confezione nuova con codice quadrato, una con bollino, un integratore o veterinario, due confezioni dello stesso medicinale, scansione in modalità aereo. Confrontare ogni scadenza con quella stampata.
- Consegna 2: scadenza e nome di almeno 10 confezioni diverse.

Gli screenshot delle prove non vanno nel repository.

## 7. Limiti

- L'elenco AIFA invecchia: un medicinale appena autorizzato può mancare finché non lo si aggiorna.
- Il codice dice cosa c'è scritto sulla scatola, non se il contenuto è giusto: la conferma resta dell'utente.

## 8. Fonti

- [Elenco dei farmaci AIFA](https://www.aifa.gov.it/web/guest/liste-dei-farmaci)
- [GS1, elenco dei campi](https://ref.gs1.org/ai/): 716 è il codice AIC italiano
- [Descrizione del Data Matrix farmaceutico italiano](https://www.ferlabel.it/data-matrix-farmaceutico-aic-in-chiaro-code-32/): fonte secondaria. Il testo ufficiale del decreto del 6 marzo 2025 non è stato letto: la conferma viene dalle confezioni vere
- [GS1 UK, giorno "00" non più ammesso](https://www.gs1uk.org/insights/news/change-of-date-format-for-regulated-healthcare-products)
