# Armadietto: specifica

Web app in italiano, a uso solo familiare, che ricorda le terapie di persone e animali e tiene l'inventario dei medicinali di casa con le scadenze. Si usa da iPhone 14 Pro e da un telefono Android, aggiunta alla schermata Home. Ogni telefono ha i propri dati, separati dagli altri.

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
| Dose non segnata | Tre richiami dopo 5, 10 e 15 minuti, poi basta |
| Avviso scadenza | 30 e 7 giorni prima, in un solo avviso riepilogativo alle 9:00 |
| Avviso scorte | Quando restano 7 giorni di terapia; per il bisogno, una quantità scelta dall'utente |
| Mensole | Una per profilo, più una per l'inventario generale |
| Dose rimandata | Un tocco rimanda di 30 minuti, poi l'orario si può cambiare. Le dosi successive non si spostano |
| Ogni X ore | Per ogni terapia l'utente sceglie se contare dall'orario previsto o da quello effettivo. Nessun valore preimpostato |
| Mesi corti | Una terapia mensile al 29, 30 o 31 passa all'ultimo giorno del mese, se quel giorno manca |
| Cambio dell'ora | Vedi sezione 4 |
| Continuità | Coda di 30 giorni sul server, avviso quando ne restano 7 |
| Profili | Si aggiungono, modificano ed eliminano nell'app, senza un numero fissato |
| Android | Supportato, con dati separati da quelli dell'iPhone: nessuna sincronizzazione |

Ipotesi di lavoro: iOS 27.2.1.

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
- Il messaggio contiene solo identificativo casuale e orario: la notifica la crea sempre il service worker. Declarative Web Push è stato provato e scartato: su iOS 27.2.1 mostra il testo del server senza avviare il service worker.
- Ogni promemoria si prende in carico in modo atomico, per non inviarlo due volte. Gli errori temporanei si riprovano ogni minuto, al massimo 5 volte.
- Un avviso per ogni dose e tre richiami, dopo 5, 10 e 15 minuti, se non è segnata. Ognuno sostituisce il precedente. Scorte e scadenze in un riepilogo alle 9:00, solo con novità.
- Il server invia solo a `*.push.apple.com` e `fcm.googleapis.com`, che conservano una notifica non consegnata per 12 ore. Al massimo 5 invii al minuto, contando tutti i telefoni.
- I messaggi non usano l'intestazione `Topic`: Google conserva al massimo quattro etichette diverse per telefono, e su un telefono spento le altre si perderebbero.
- Se una dose è stata segnata senza rete, un richiamo può arrivare lo stesso: il testo dice "già registrata".
- Ogni apertura dell'app con rete rinnova la coda. L'app avvisa di aprirla prima che i promemoria finiscano.

## 6. Privacy e sicurezza

- Il server conserva solo l'iscrizione push, identificativi casuali, orari e stato di invio. Nomi di persone e medicinali restano sul telefono.
- Gli endpoint sono protetti da un codice segreto scelto dall'utente, salvato nei secret di Cloudflare e inserito una sola volta nell'app.
- Le chiavi push si generano nel browser dell'utente, che le copia nei secret di Cloudflare.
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
| `promemoria` | identificativo casuale, tipo di avviso, dose collegata, orario, ora di ricezione |
| `impostazioni` | ultimo backup, codice di accesso, identificativo del telefono, avvisi già mostrati, ultimo aggiornamento della coda |

- Ogni dose ricorda da quali confezioni ha scalato, così l'annullamento ripristina le quantità esatte.
- Ogni dose prevista ha un identificativo unico: un doppio tocco non scala due volte.
- Modificare una terapia chiude la versione attuale e ne apre una nuova: lo storico non cambia.
- Le quantità sono numeri interi in millesimi di unità.

Sul server (Cloudflare D1): iscrizione push, identificativi casuali, orari in UTC, stato di invio.

## 8. Codici e anagrafica

### Codici
- Safari su iOS non supporta BarcodeDetector: si usa `zxing-wasm`.
- GS1 Data Matrix: prodotto, lotto, scadenza e codice AIC (campo 716, 9 cifre) se presente. Il giorno di scadenza "00" vale la fine del mese. Se la struttura non torna si scarta tutto. Il testo ufficiale del decreto del 6 marzo 2025 non è stato letto: la conferma viene dalle confezioni vere.
- Confezione già presente: con il codice AIC l'app riconosce il medicinale; senza, segnala solo una confezione con lo stesso lotto e lo stesso mese di scadenza, e sceglie l'utente.
- La foto del codice si scatta dentro l'app, se il browser lo permette. Aprire la fotocamera del telefono può far chiudere Chrome su Android, con il messaggio "Memoria insufficiente" (visto il 27 dicembre 2026).
- Vecchio bollino: codice a barre Code 32. Da qui si ricava il codice AIC, mentre la scadenza va presa da foto o a mano.
- Il bollino è ammesso sui nuovi lotti fino all'8 febbraio 2027, e quelle confezioni restano in vendita fino a scadenza. Entrambi i codici servono a lungo.

### Foto di scadenza e nome
- Se nel modulo manca la scadenza o il nome si può fotografarli, anche nell'inserimento a mano. Si legge ciò che sta nella cornice, direttamente dal video: niente foto salvate, niente fotocamera esterna.
- `tesseract.js` con un solo motore (SIMD, solo LSTM) e l'italiano in `public/lettura/` (pacchetto `@tesseract.js-data/ita` 1.0.0, variante `4.0.0_best_int`). Circa 3 MB compressi, scaricati al primo uso e poi disponibili senza rete.
- Prima della lettura si tolgono ombre e luce diseguale (`src/scansione/immagine.ts`), poi si legge quattro volte. Se non basta si riprova con altre distanze di fuoco.
- Una data si compila da sola solo se è l'unica trovata, letta uguale almeno due volte, non passata ed entro 6 anni. Altrimenti l'app elenca le date e sceglie l'utente. Una data inesistente, come 13/2028, vale come non letta.
- Un nome non si compila mai da solo: fino a 5 proposte dall'elenco AIFA, più il testo letto.

### Anagrafica AIFA
- Fonte: AIFA, open data CC-BY 4.0, da citare nell'app. Pagina: https://www.aifa.gov.it/web/guest/liste-dei-farmaci
- File: https://drive.aifa.gov.it/farmaci/confezioni_fornitura.csv (separatore `;`, 82 MB, 159.835 confezioni a dicembre 2026).
- Campi utili: `CODICE_AIC` (9 cifre, unico), `DENOMINAZIONE`, `DESCRIZIONE`, `FORMA`, `PA_ASSOCIATI`, `STATO_AMMINISTRATIVO`.
- `node strumenti/riduci-aifa.mjs`, lanciato a mano, lo riduce a un indice di circa 1,6 MB compresso, salvato nel repository: un guasto del sito AIFA non blocca la pubblicazione. L'app lo scarica alla prima scansione e poi lo usa offline. Va aggiornato almeno a ogni fase.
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

Il database D1 si crea alla prima pubblicazione. Il token generato da Cloudflare è bastato, senza aggiungere permessi.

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

## 17. Stato attuale (30 dicembre 2026)

**Fase 1 chiusa con l'ok dell'utente il 25 dicembre 2026. Fase 2 chiusa con l'ok dell'utente il 25 dicembre 2026, dopo le sue prove sul telefono: entrambe le consegne sono pubblicate (commit `9ccd0fd`). Fase 3 chiusa con l'ok dell'utente il 26 dicembre 2026, dopo le sue prove su iPhone e Android: pubblicata (commit `9ce1e03`). Fase 4: progetto approvato il 26 dicembre 2026, consegna 1 (codici) pubblicata lo stesso giorno (commit `f43a4ac`) e da provare sui telefoni. Progetti approvati in `docs/superpowers/specs/`.**

### Online
- App e server sono pubblicati su Cloudflare (Worker `armadietto`) dal branch `main`. L'indirizzo `workers.dev` si legge nel pannello di Cloudflare e non è riportato qui, perché il repository è pubblico.
- Cloudflare pubblica a ogni aggiornamento di `main`, con `npm run build` e poi `npx wrangler deploy`. Le build di anteprima sono disattivate.
- Il database D1 è stato creato da solo alla prima pubblicazione, senza aggiungere permessi al token.
- I due secret sono inseriti in Settings > Runtime variables and secrets > **Production**. La sezione simile delle build non va usata: l'app non la vede.
- Il controllo della coda parte circa 27 secondi dopo l'inizio di ogni minuto.

### Fase 4, consegna 1
- Scansione di Data Matrix e bollino, foto del codice come riserva, ricerca nell'elenco AIFA, modulo di conferma.
- 180 test automatici e 24 percorsi nel browser superati, tipi senza errori. La fotocamera è simulata e i codici sono generati: la lettura di confezioni vere la conferma solo l'utente.
- La pagina ora permette l'esecuzione di WebAssembly (`wasm-unsafe-eval` in `public/_headers`), necessaria al lettore. Il JavaScript generato al volo resta vietato.
- Prime prove del 27 dicembre 2026. iPhone: scadenza letta, ma la stessa scatola riscansionata non risultava già presente. Samsung: messaggio di Chrome "Memoria insufficiente" e ritorno a Inventario. Correzioni pubblicate lo stesso giorno (commit `5f63296`): avviso esplicito se il medicinale o il lotto è già presente, foto scattata dentro l'app, annullare la foto non chiude più la scansione. 182 test e 26 percorsi nel browser superati.
- Seconde prove del 27 dicembre 2026. iPhone: medicinale già presente segnalato, medicinale nuovo trovato nell'elenco, prodotto veterinario con la sola scadenza, come previsto. Samsung: la stessa scatola letta dall'iPhone non viene letta, né inquadrata né fotografata.
- Causa probabile, riprodotta solo con immagini generate: codice stampato a puntini staccati, che più è nitido meno si legge. Correzione pubblicata lo stesso giorno (commit `de951e4`): opzione `tryDenoise` e lettura a dimensione piena e al 70%. Nelle simulazioni con i puntini la sola lettura di prima riusciva in 38 inquadrature su 72; quella nuova, su una serie simile, in 61 su 64. 184 test e 28 percorsi nel browser superati.
- Terza segnalazione dal Samsung: immagine sfocata o mossa, codice non leggibile nemmeno dallo screenshot. Chrome su Android usa già il fuoco automatico continuo. Correzione pubblicata il 28 dicembre 2026 (commit `a7ebdd2`): punto di fuoco al centro, distanze di fuoco da 10 a 30 cm provate in sequenza se non legge, scelta di una foto già fatta e riga "Dati tecnici" dopo una foto non riuscita. 184 test e 30 percorsi nel browser superati, con fotocamera simulata.
- 30 dicembre 2026: l'utente conferma che la scansione funziona su S26 e iPhone, con medicinali per persone e veterinari. Esito riferito a voce. Non ancora riferiti: S21, vecchio bollino, scansione in modalità aereo.

### Fase 4, consegna 2
- Costruita il 30 dicembre 2026: foto di scadenza e nome. Pubblicata lo stesso giorno (commit `2d5de9b`), da provare su almeno 10 confezioni vere: con meno di 7 scadenze giuste ci si ferma e si decide con l'utente.
- Misura su 96 scritte **simulate** (stampa, stampa a puntini, chiaro su scuro, rilievo), una sola inquadratura ciascuna: 60 date compilate da sole, tutte giuste; in 18 la data giusta è tra le proposte; in 5 le proposte sono tutte sbagliate; in 13 niente. Quasi tutti i casi non letti sono scritte in rilievo.
- Quattro letture richiedono circa mezzo secondo sul PC. Il tempo sui telefoni non è misurato.
- 216 test automatici e 35 percorsi nel browser superati, tipi senza errori. Fotocamera e scritte sono simulate.

### Fase 3
- iPhone, 25 dicembre 2026: prova, dose e secondo avviso arrivati a schermo bloccato, il primo a +28 s. Il secondo avviso si aggiungeva al primo invece di sostituirlo: corretto togliendo il primo, da confermare sul telefono.
- Android, 25 dicembre 2026: inviate a +27 s, ricevute a +60 s (prova) e +78 s (dose). La dose è comparsa solo aprendo l'app: vedi sezione 19.
- Android, più tardi: tolti il risparmio energetico e le restrizioni di Chrome su un telefono, prova e dosi arrivate a +28 e +29 s. Un secondo avviso è arrivato a +37 s, altri tre (14:00, 16:39 e 17:30) non risultavano ricevuti. L'ultimo era stato inviato a telefono spento, insieme a una dose arrivata alla riaccensione. Su un secondo telefono Android la dose è arrivata a +1 min 52 s, solo allo sblocco.
- Su richiesta dell'utente il secondo avviso a 30 minuti è sostituito da tre richiami a 5, 10 e 15 minuti. Il registro ora segna la ricezione prima di mostrare la notifica. Pubblicato il 25 dicembre 2026 (commit `9ce1e03`).
- Prove dei richiami su due Android, stessa rete Wi-Fi. Sul secondo telefono dose a +27 s e, secondo l'utente, richiami arrivati. Sul primo, in Wi-Fi: dose delle 18:20 e richiamo delle 18:35 non ricevuti, richiamo delle 18:25 a +2 min 39 s, delle 18:30 a +31 s. Sullo stesso telefono con i soli dati mobili: dose e tre richiami tutti ricevuti entro +28 s, con una sola notifica visibile, come previsto. Chiesto all'utente di dimenticare la rete Wi-Fi e ricollegarsi, poi prova ripetuta in Wi-Fi: dose e tre richiami tutti ricevuti entro +30 s.
- 26 dicembre 2026: l'utente conferma che tutti gli avvisi sono arrivati e che le prove rimaste sono superate (tre richiami su iPhone, dose segnata in anticipo e dopo l'avviso, dose rimandata, due dosi alla stessa ora, dopo la notte, modalità aereo). Esito riferito a voce, senza orari.
- Dopo un aggiornamento la pagina già aperta resta alla versione vecchia finché non si chiude e riapre l'app, mentre il service worker è già nuovo: gli avvisi programmati dalla pagina vecchia possono risultare "non più validi".
- 160 test automatici e 18 percorsi nel browser superati, tipi senza errori. Iscrizione push e consegna sono simulate: le notifiche vere le confermano solo i telefoni.
- Tempo di calcolo per 5 invii, misurato sul PC: circa 1,1 ms, senza le operazioni sul database. Il valore reale va letto in Cloudflare.

### Verificato
- Test automatici, rieseguiti il 25 dicembre 2026: 28 su orari e server, 5 nel browser, tutti superati.
- Sull'iPhone dell'utente, iOS 27.2.1, app chiusa e telefono bloccato, 24 dicembre 2026:

| Prova | Formato | Inviata | Ricevuta dall'app | Testo |
|---|---|---|---|---|
| 16:44 | dichiarativo | +27 s | no | generico |
| 16:55 | dichiarativo | +27 s | no | generico |
| 16:56 | classico | +28 s | +29 s | letto dal telefono |

- Il formato classico è quindi l'unico rimasto nel codice. Gli esiti delle prove di affidabilità sono nella sezione 18.
- Il campo dell'orario non esce più dal riquadro, confermato dall'utente.

## 18. Prove di affidabilità

Eseguite dall'utente sul suo iPhone il 24 e 25 dicembre 2026: **tutte superate**. Istruzioni ed etichette qui sotto descrivono la pagina di prova della fase 1, sostituita da Altro > Promemoria e notifiche. Le prove della fase 3 sono nel suo progetto.

### Esiti

| Prova | Prevista | Inviata | Ricevuta dall'app | Testo |
|---|---|---|---|---|
| 1 e 3: dopo ore e dopo la notte | 25/12 08:00 | +27 s | +28 s | letto dal telefono |
| 2: senza rete | 24/12 20:09 | +27 s | +31 min, al ritorno della rete | letto dal telefono |

- Una sola notifica vale per le prove 1 e 3: programmata la sera prima, con l'app chiusa fino all'arrivo. L'utente ha confermato questa condizione e la modalità aereo della prova 2.
- Tempo di calcolo: P99 6,4 ms su circa 1.200 esecuzioni, nessuna fallita. È il 99° percentile, non il massimo: ricontrollarlo nella fase 3, con più promemoria.

### Preparazione
1. Aprire Armadietto dall'icona nella schermata Home, non da Safari.
2. Controllare che nel Registro i titoli siano "Prevista …" e non "Prova A/B, prevista …". Nel secondo caso è in uso la versione vecchia: chiudere l'app dal selettore, riaprirla, aspettare 10 secondi, poi chiuderla e riaprirla ancora.
3. Controllare che compaia "Notifiche attive su questo telefono".
4. Programmare ogni prova con "Oppure a un orario scelto". Ogni prova deve comparire nel Registro come "In coda".

In tutte le prove il testo atteso è "Prova delle HH:MM: testo letto dal telefono."

### Prova 1: dopo alcune ore
1. Programmare un orario ad almeno 3 ore di distanza.
2. Chiudere l'app dal selettore e non riaprirla fino alla notifica.

**Esito atteso:** arriva entro un minuto dall'orario previsto. Il Registro riporta "Inviata" e "Ricevuta" con circa +30 s.

### Prova 2: senza rete
1. Programmare un orario comodo, non a cavallo della prova 1.
2. Cinque minuti prima attivare la modalità aereo e controllare che anche il Wi-Fi sia spento.
3. Disattivarla dieci minuti dopo l'orario previsto.

**Esito atteso:** nessuna notifica mentre manca la rete, poi arriva poco dopo il ritorno della connessione. Il Registro riporta "Inviata" con circa +30 s e "Ricevuta" con circa +10 minuti.

### Prova 3: dopo la notte
1. Programmare un orario del mattino seguente.
2. Lasciare il telefono bloccato tutta la notte, con l'app chiusa.
3. Controllare che Sonno, Non disturbare o altre modalità non silenzino gli avvisi a quell'ora.

**Esito atteso:** come la prova 1.

### Misura: tempo di calcolo
In Cloudflare aprire `armadietto` > Metrics e leggere CPU Time, dopo le prove.

**Esito atteso:** sotto 10 ms, il limite gratuito per esecuzione, e zero errori. In locale un invio ha richiesto circa 6 ms la prima volta e 1,3 ms a regime.

### Cosa raccogliere
Uno screenshot di Registro e Diagnosi, il valore CPU Time e l'elenco delle notifiche mancanti o con un testo diverso.

### Come leggere un esito diverso

| Cosa si vede | Significato |
|---|---|
| "Non inviata" nel Registro | L'invio è fallito: accanto ci sono codice e motivo |
| "In coda" dopo l'orario previsto | Il controllo ogni minuto non parte, o sta riprovando: guardare i log del Worker |
| "Inviata", ma nessuna notifica | Apple ha accettato il messaggio e l'iPhone non l'ha mostrato: controllare rete e modalità attive |
| Notifica arrivata, ma "Ricezione non registrata" | Il service worker non ha salvato l'ora di arrivo |
| "(Testo locale: non trovato)" o "errore" nella notifica | L'app è partita, ma non ha letto i dati sul telefono |

**Fase 1 superata** se tutte e tre le notifiche arrivano con il testo atteso e il calcolo resta sotto 10 ms. Altrimenti si rivede l'approccio prima della fase 2.

## 19. Problemi aperti

- **Nessuna riserva se iOS non avvia l'app.** Con il formato classico, se il service worker non parte non compare nulla. Il formato dichiarativo mostrerebbe almeno un testo generico, ma non quello locale. Nelle prove non è mai successo, ma sono solo tre notifiche: tenerlo d'occhio nella fase 3.
- **Notifiche perse dopo 12 ore senza rete.** Scelta confermata nella fase 3: le dosi non segnate restano visibili in Oggi.
- **Aggiornamento dell'app poco evidente.** Una versione nuova può richiedere due chiusure e riaperture. Migliorarlo nella fase 6.
- **Resti della fase 1.** Sul server le tabelle `iscrizione` e `promemoria`, sul telefono il database `armadietto-prova`: non servono più, tranne il codice di accesso che l'app copia da lì. Eliminarli richiede l'ok dell'utente.
- **Dipendenze di build.** `npm audit` ha segnalato 4 avvisi di gravità media in strumenti collegati a `vite-plugin-pwa`, non inclusi nell'app. La correzione proposta richiede una versione precedente: ricontrollare a ogni fase.
- **Android: consegna in ritardo ad app chiusa.** Il server ha inviato in orario, con urgenza alta, ma la notifica è comparsa solo aprendo l'app. Causa probabile: il risparmio energetico del telefono blocca Chrome in sottofondo. Su un telefono, tolte le restrizioni, i primi avvisi sono arrivati in orario; sull'altro è da provare. Alcuni secondi avvisi non sono mai stati registrati, e senza l'intestazione `Topic` il problema è rimasto. Sul primo telefono manca qualche avviso in Wi-Fi e nessuno con i dati mobili, in una sola prova: il sospetto è la gestione del Wi-Fi di quel telefono. Una prova successiva in Wi-Fi è riuscita: da confermare con almeno due giorni di uso normale. Finché non è risolto, su Android i promemoria non sono affidabili.
- **Dosi doppie tra telefoni.** Con dati separati, una dose segnata su un telefono non risulta sull'altro: la stessa terapia va gestita da un solo telefono.

## 20. Prossimi passi

1. Fatto: prove della sezione 18 superate ed esiti registrati.
2. Fatto: fase 1 chiusa.
3. Fatto: profili senza limite, Android con dati separati.
4. Fatto: progetto della fase 2 approvato e consegna 1 costruita (profili, medicinali, terapie, Oggi, scorte, backup). Pubblicate e provate dall'utente entrambe le consegne, compresa la seconda: ricerca e filtri dell'inventario, storico.
5. Fatto: progetto della fase 3 approvato e costruito.
6. Fatto: fase 3 pubblicata e provata dall'utente su iPhone e Android.
7. Fatto: fase 3 chiusa. Restano da controllare l'uso normale per almeno due giorni sul primo telefono Android e il tempo di calcolo in Cloudflare con la sola versione nuova.
8. Fatto: progetto della fase 4 approvato, consegna 1 pubblicata e provata dall'utente su iPhone e S26. Consegna 2, le foto, pubblicata: provarla su almeno 10 confezioni.
9. Proposte da decidere: aggiornamento automatico dell'app, guida alla batteria per Android, pulizia dei resti della fase 1.

### Riprendere il lavoro da una sessione nuova
- Partire dal branch `claude/affectionate-hypatia-xbd0qv`: queste sezioni si trovano lì finché non viene unito a `main`.
- Eseguire `npm ci`, poi `npm test` e `npm run test:e2e`. Non servono chiavi: i test creano valori finti.
- I test nel browser richiedono Chromium: `npx playwright install chromium`. Su Windows, dall'app Claude, impostare prima `PLAYWRIGHT_BROWSERS_PATH=0`, sia per installarlo sia per i test: finisce in `node_modules` e va reinstallato dopo ogni `npm ci`.
- Solo per `npm run dev` serve un file `.dev.vars`, ignorato da git, con valori **di prova** per `CODICE_ACCESSO` e `CHIAVE_PUSH`. Non usare quelli veri.
- I secret veri esistono solo in Cloudflare, dove non si possono rileggere. Il codice di accesso è anche nel gestore di password dell'utente. Se si perde, si genera un codice nuovo e si sostituisce in Cloudflare e nell'app. Se si cambia `CHIAVE_PUSH`, bisogna riattivare le notifiche sull'iPhone.
