# Armadietto: specifica

Web app in italiano, a uso solo familiare, che ricorda le terapie di persone e animali e tiene l'inventario dei medicinali di casa con le scadenze. Si usa da iPhone 14 Pro, aggiunta alla schermata Home. La gestisce una sola persona, da un solo telefono, per tutti i profili.

**Priorità in caso di conflitto:**
1. correttezza di orari, dosi e scadenze
2. velocità nel segnare una dose
3. grafica 3D

Le voci segnate *(ipotesi)* non sono ancora confermate.

## 1. Regole di base

- Web app installabile (PWA), utilizzabile offline. Niente app nativa, niente account utente.
- Dosi e orari li inserisce SEMPRE l'utente da ricetta o foglietto. L'app NON DEVE mai proporre, calcolare o dedurre un dosaggio.
- Tutto ciò che arriva da codice o foto va mostrato in un modulo modificabile e salvato solo dopo conferma.
- Categorie: farmaci, integratori, prodotti veterinari. Niente cerotti, termometri o dispositivi.
- Si lavora solo in questo repository.

## 2. Decisioni confermate

| Tema | Decisione |
|---|---|
| Nome | Armadietto |
| Stack | TypeScript, Vite, Three.js (caricato solo aprendo la dispensa) |
| Pubblicazione | Cloudflare: app e server nello stesso servizio. Non GitHub Pages, per non condividere il dominio con altre app |
| Server notifiche | Cloudflare Workers con cron ogni minuto, piano gratuito |
| Lettura foto | OCR sul telefono, senza inviare immagini a servizi esterni |
| Backup | Esporta e importa un file a mano, non cifrato, con promemoria mensile |
| Dose non segnata | Un secondo avviso dopo 30 minuti, poi basta |
| Avviso scadenza | 30 e 7 giorni prima, in un solo avviso riepilogativo alle 9:00 |
| Avviso scorte | Quando restano 7 giorni di terapia; per il bisogno, una quantità scelta dall'utente |
| Mensole | Una per profilo, più una per l'inventario generale |
| Dose rimandata | Un tocco rimanda di 30 minuti, poi l'orario si può cambiare. Le dosi successive non si spostano |
| Ogni X ore | Per ogni terapia l'utente sceglie se contare dall'orario previsto o da quello effettivo. Nessun valore preimpostato |
| Mesi corti | Una terapia mensile al 29, 30 o 31 passa all'ultimo giorno del mese, se quel giorno manca |
| Cambio dell'ora | Vedi sezione 4 |
| Continuità | Coda di 30 giorni sul server, avviso quando ne restano 7 |

Ipotesi di lavoro: iOS 27.2.1, fino a 5 profili *(ipotesi)*.

## 3. Funzioni della versione 1

### Profili
Più persone e animali, con nome, tipo e colore.

### Medicinali e confezioni
- Un medicinale ha nome, principio attivo, a cosa serve, categoria e note.
- Può avere più confezioni, ognuna con scadenza, lotto facoltativo e quantità residua.
- Può stare solo in inventario, senza terapia, oppure essere usato da più profili.

### Terapie
Collegano profilo, medicinale, dose e frequenza:
- una o più volte al giorno a orari fissi
- ogni X ore
- giorni alterni o giorni della settimana
- una volta al mese
- ciclo con data di fine
- al bisogno: nessun promemoria, ora dell'ultima dose in evidenza

### Oggi
- È la schermata iniziale ed elenca le dosi del giorno per profilo.
- Ogni dose si segna presa, saltata o rimandata con un tocco, e si può annullare.
- Se la dose risulta già presa, l'app avvisa prima di registrarne un'altra.
- Lo storico è consultabile.

### Scorte
- Ogni dose presa scala la quantità dalla confezione non scaduta che scade prima.
- Annullare la dose ripristina la quantità.
- L'app avvisa quando la scorta sta per finire.
- Una confezione scaduta non viene mai scalata in automatico.

### Inventario
Elenco con ricerca e filtri per categoria, in scadenza e scaduti. Avvisa prima della scadenza.

### Inserimento
In quest'ordine:
1. scansione del codice con la fotocamera
2. foto della confezione, per nome e scadenza
3. inserimento manuale, sempre disponibile

## 4. Orari

- Fuso Europe/Rome.
- Gli orari fissi seguono l'orologio. "Ogni X ore" conta le ore reali trascorse.
- Un orario che cade nell'ora saltata (passaggio all'ora legale) passa alle 3:00.
- Un orario nell'ora ripetuta (ritorno all'ora solare) suona una volta sola.
- Vanno gestiti la mezzanotte e i mesi senza il giorno 29, 30 o 31.

## 5. Notifiche

- Su iPhone una web app non può programmare notifiche locali: servono Web Push, app nella schermata Home e un server che invii all'ora giusta.
- Il permesso si chiede dopo un tocco dell'utente.
- Il testo lo compone il service worker leggendo i dati locali, con un testo generico di riserva.
- Il messaggio usa il formato Declarative Web Push, che contiene il testo generico di riserva, e resta leggibile dal service worker. `mutable` va indicato sia all'esterno sia dentro `notification`, per le versioni meno recenti di iOS. *(ipotesi)*: nella prima prova, su iOS 27.2.1, è comparso solo il testo di riserva. La fase 1 confronta questo formato (A) con quello classico (B) per scegliere il definitivo.
- Ogni promemoria si prende in carico in modo atomico, per non inviarlo due volte. Gli errori temporanei si riprovano ogni minuto, al massimo 5 volte.
- Il server invia solo a indirizzi `*.push.apple.com`. Apple conserva una notifica non consegnata per 12 ore.
- Se una dose è stata segnata senza rete, il secondo avviso può arrivare lo stesso: il testo dice "già registrata".
- Ogni apertura dell'app con rete rinnova la coda. L'app avvisa di aprirla prima che i promemoria finiscano.

## 6. Privacy e sicurezza

- Il server conserva solo l'iscrizione push, identificativi casuali, orari e stato di invio. Nomi di persone e medicinali restano sul telefono.
- Gli endpoint sono protetti da un codice segreto scelto dall'utente, salvato nei secret di Cloudflare e inserito una sola volta nell'app.
- Le chiavi push si generano sul telefono dell'utente, che le copia nei secret di Cloudflare.
- I secret sono due: `CODICE_ACCESSO` (almeno 16 caratteri) e `CHIAVE_PUSH` (chiave privata). La chiave pubblica si ricava da quella privata.
- Nella firma inviata ad Apple il contatto obbligatorio è l'indirizzo dell'app, non un'email.
- Chiavi e token MAI nel codice, nel repository o in chat.
- Il repository è pubblico: nessun dato personale o sanitario reale nel codice, nei test o negli esempi.
- Il file di backup contiene dati sanitari in chiaro: va conservato in un posto privato, mai nel repository.

## 7. Modello dati

IndexedDB, con versione dello schema e migrazioni.

| Archivio | Contenuto |
|---|---|
| `profili` | nome, persona o animale, colore |
| `medicinali` | nome, principio attivo, a cosa serve, categoria, note, forma, unità, codice AIC, soglia scorta |
| `confezioni` | medicinale, scadenza, lotto, quantità iniziale e residua |
| `terapie` | profilo, medicinale, dose, frequenza, inizio, fine |
| `dosi` | terapia, orario previsto ed effettivo, stato, quantità scalata da ogni confezione |
| `promemoria` | identificativo anonimo e dose collegata |
| `impostazioni` | preferenze, ultimo backup, stato della coda |

- Ogni dose ricorda da quali confezioni ha scalato, così l'annullamento ripristina le quantità esatte.
- Ogni dose prevista ha un identificativo unico: un doppio tocco non scala due volte.
- Modificare una terapia chiude la versione attuale e ne apre una nuova: lo storico non cambia.
- Le quantità sono numeri interi in millesimi di unità.

Sul server (Cloudflare D1): iscrizione push, identificativi casuali, orari in UTC, stato di invio.

## 8. Codici e anagrafica

### Codici
- Safari su iOS non supporta BarcodeDetector: si usa `zxing-wasm`.
- GS1 Data Matrix: prodotto, lotto, scadenza e codice AIC se presente. Il formato va verificato sulle specifiche GS1, compreso il giorno di scadenza "00".
- Vecchio bollino: codice a barre Code 32. Da qui si ricava il codice AIC, mentre la scadenza va presa da foto o a mano.
- Il bollino è ammesso sui nuovi lotti fino all'8 febbraio 2027, e quelle confezioni restano in vendita fino a scadenza. Entrambi i codici servono a lungo.

### Anagrafica AIFA
- Fonte: AIFA, open data CC-BY 4.0, da citare nell'app. Pagina: https://www.aifa.gov.it/web/guest/liste-dei-farmaci
- File: https://drive.aifa.gov.it/farmaci/confezioni_fornitura.csv (separatore `;`, 82 MB, 159.835 confezioni a dicembre 2026).
- Campi utili: `CODICE_AIC` (9 cifre, unico), `DENOMINAZIONE`, `DESCRIZIONE`, `FORMA`, `PA_ASSOCIATI`, `STATO_AMMINISTRATIVO`.
- In fase di build il file si riduce a un indice locale di circa 1,6 MB compresso, caricato solo quando serve e poi disponibile offline.
- Per veterinari e integratori si usa l'inserimento manuale.

## 9. Dispensa 3D

- Armadietto fisso, in stile giocattolo: forme morbide, colori vivaci, un po' di texture.
- L'armadietto non ruota e non si sposta. Un tocco apre le ante, un tocco su una mensola fa zoom.
- Un tocco su un medicinale lo porta in primo piano: lì si gira trascinando e se ne leggono i dati.
- Un medicinale usato da più profili appare su ogni loro mensola, ma la scorta è unica.
- Forme diverse per scatola, flacone e tubetto. Confezioni generiche con il nome del medicinale: NON riprodurre loghi o grafiche dei marchi.
- Le confezioni in scadenza e scadute si distinguono a colpo d'occhio, non solo per il colore.
- Vista a elenco sempre a un tocco, con le stesse funzioni. Se WebGL manca o fallisce, l'app passa all'elenco.
- Rispetta "Riduci movimento" e interrompe il rendering quando la scena è ferma o nascosta.

## 10. Dipendenze approvate

| Uso | Libreria | Fase |
|---|---|---|
| Base | `typescript`, `vite`, `vite-plugin-pwa` | 1 |
| Server | `wrangler` | 1 |
| Test | `vitest`, `@playwright/test` | 1 |
| Interfaccia | `preact` | 2 |
| Database locale | `idb` | 2 |
| Fusi orari | `temporal-polyfill` | 2 |
| Codici | `zxing-wasm` | 4 |
| OCR | `tesseract.js`, con la lingua italiana | 4 |
| 3D | `three` | 5 |

L'invio push usa solo le funzioni crittografiche native (`server/webpush.ts`): `@pushforge/builder`, approvata nel piano, è stata tolta perché usa ancora la vecchia bozza `aesgcm` invece dello standard `aes128gcm` (RFC 8291).

Ogni altra dipendenza richiede un ok esplicito.

## 11. Struttura dei file

```
src/
  dominio/     regole pure: orari, frequenze, scorte, scadenze, GS1
  dati/        IndexedDB, migrazioni, backup
  schermate/   Oggi, Inventario, Terapie, Profili, Storico, Impostazioni
  scansione/   codici, OCR, ricerca AIFA
  dispensa3d/  scena, caricata solo all'apertura
  sw.ts        offline e testo delle notifiche
server/        Worker: iscrizione, coda, invio ogni minuto
strumenti/     riduzione del CSV AIFA
test/          dominio, dati, server, percorsi nel browser
```

## 12. Pubblicazione

Il repository è collegato a Cloudflare, che pubblica quando si aggiorna `main`. Unire a `main` equivale quindi a pubblicare e richiede sempre un ok esplicito, anche per la prova della fase 1. Le build di anteprima degli altri branch vanno disattivate.

Il database D1 si crea alla prima pubblicazione. Secondo la documentazione, il token che Cloudflare genera da solo non include il permesso D1: va aggiunto a mano, se la pubblicazione lo richiede.

## 13. Fasi

Alla fine di ogni fase ci si ferma, si indica cosa provare sull'iPhone e si aspetta l'ok. Dopo l'approvazione si aggiornano la fase attuale in CLAUDE.md e le decisioni cambiate in questo file, poi si chiede se unire a `main`.

1. **Prova delle notifiche**: pagina minima e server, con una notifica programmata che arriva sull'iPhone ad app chiusa. È il rischio maggiore: se non è affidabile, si rivede l'approccio.
   - Comandi: attiva le notifiche, programma tra 2 minuti, programma a un orario scelto.
   - Prove: app chiusa, telefono bloccato, dopo diverse ore.
   - Un registro confronta l'orario previsto con quello di invio e, quando iOS lo permette, di ricezione.
   - Si misura il tempo di calcolo del server: il limite gratuito è 10 ms per esecuzione.
   - Account, chiavi e pubblicazione sono guidati un passo alla volta.
2. **Base**: dati, profili, medicinali, terapie, Oggi, scorte, inventario, backup. Senza 3D.
3. **Promemoria** collegati alle terapie reali.
4. **Scansione e foto**.
5. **Dispensa 3D**.
6. **Rifinitura**: offline, prestazioni, accessibilità.

A fine fase si scrive in breve: cosa funziona, esito reale dei test, cosa resta aperto.

## 14. Fuori dalla versione 1

Controllo delle interazioni, consigli medici, account multipli, sincronizzazione, PDF per il medico, scadenza dopo l'apertura, avviso doppioni. Nessuna funzione non richiesta: le idee si propongono a fine fase.

## 15. Fermarsi e chiedere prima di

- cancellare file o dati
- aggiungere dipendenze non approvate
- cambiare lo schema dei dati dopo la fase 2
- unire a `main` o pubblicare
- attivare servizi a pagamento

Se lo stesso problema resiste a 3 tentativi, ci si ferma e si spiega cosa è stato provato.

## 16. Completato quando

- I test automatici passano e coprono: ogni tipo di frequenza, cambio dell'ora, fine mese, scalo e ripristino delle scorte, lettura del Data Matrix, scadenze.
- Una dose si segna dalla schermata Oggi con un solo tocco.
- L'app si apre e funziona offline.
- Un backup esportato e reimportato restituisce gli stessi dati.
- L'utente ha confermato sul suo iPhone notifiche, scansione e fluidità del 3D. Queste prove le fa solo l'utente: non vanno dichiarate superate al suo posto.
