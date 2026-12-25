# Fase 2: base. Progetto

Data: 25 dicembre 2026. Stato: **approvato dall'utente il 25 dicembre 2026**.

Completa `SPEC.md`, che resta valida. Dove la specifica tace, la scelta è segnata con **[scelta]**: è una proposta, che l'utente può correggere.

## 1. Scopo

Un'app da usare ogni giorno, anche senza rete, per non saltare né ripetere una dose e, in secondo luogo, per non restare senza medicinali o con confezioni scadute. Lo scopo è una lettura di Claude, non una frase dell'utente.

**Obiettivi**
- Segnare una dose con un tocco dalla schermata Oggi.
- Orari, dosi e scorte sempre corretti, anche con doppio tocco, cambio dell'ora e fine mese.
- Nessuna perdita di dati: il backup arriva già nella prima consegna.

**Fuori da questa fase**
- Promemoria e notifiche legati alle terapie (fase 3), codici e foto (fase 4), 3D e animazioni (fase 5).
- Sincronizzazione tra telefoni.
- Qualsiasi dosaggio proposto, calcolato o dedotto.

**Sarebbe un fallimento se** l'app desse per presa una dose non segnata, scalasse due volte la stessa dose o usasse una confezione scaduta.

## 2. Approcci

| Approccio | Pro | Contro |
|---|---|---|
| **Due consegne (scelto dall'utente)** | Dosi e orari si provano presto; i dati veri sono protetti subito dal backup | Due giri di prove e due pubblicazioni |
| Consegna unica | Un solo giro di prove | Gli errori di impostazione emergono tardi |

**Consegna 1:** profili, medicinali e confezioni, terapie, Oggi, scorte, backup.
**Consegna 2:** inventario con ricerca e filtri, storico.

Ogni consegna finisce con test, prove dell'utente sul telefono e richiesta di ok. La pubblicazione richiede sempre un ok esplicito.

## 3. Schermate della consegna 1

Barra in basso: **Oggi, Inventario, Terapie, Altro**.

### Oggi
```
OGGI · venerdì 25 dicembre
● Persona A
  08:00  Medicinale X · 1 compressa    ✓ presa 08:04  [Annulla]
  20:00  Medicinale Y · 1 compressa    [Presa] [Salta] [+30 min]
  Al bisogno
  Medicinale W · ultima: ieri 14:10    [Segna una dose]
● Gatto
  09:00  Medicinale Z · 0,5 compresse  ! non segnata  [Presa] [Salta]
```
- Le dosi del giorno sono raggruppate per profilo e ordinate per orario.
- **Presa** registra l'ora attuale. L'ora si può correggere dopo, toccandola, ma non può essere futura. Serve a chi segna in ritardo, soprattutto per le terapie contate dall'orario effettivo.
- **Una dose non segnata resta tale.** L'app non la considera mai presa o saltata da sola.
- Le dosi di ieri ancora non segnate, e quelle rimandate ancora aperte, restano in cima sotto "Da prima". **[scelta]** Quelle più vecchie si vedono nello storico, con la consegna 2. Fa eccezione la dose aperta di una terapia contata dall'orario effettivo: resta finché non viene segnata, perché blocca la successiva.
- Segnare una dose con più di un'ora di anticipo chiede conferma, per evitare tocchi sbagliati. **[scelta]**
- **+30 min** parte dall'orario previsto o, se è già passato, da adesso. L'orario nuovo si può cambiare. **[scelta]**
- **Annulla** riporta la dose allo stato precedente e ripristina le quantità esatte.
- **Al bisogno:** l'ora dell'ultima dose è sempre visibile. Se è di meno di 24 ore fa, l'app la mostra e chiede conferma prima di registrarne un'altra, senza dire se sia opportuno. **[scelta]**
- In alto compaiono gli avvisi su scorte, scadenze e backup.
- La schermata si aggiorna al cambio di giorno e quando l'app torna in primo piano.

### Terapie
- Il modulo chiede profilo, medicinale, dose, frequenza, inizio e fine facoltativa. Dose e orari partono sempre vuoti.
- Prima di salvare mostra le prossime dosi, da controllare. Una terapia nuova vale da adesso, salvo scelta diversa: gli orari di oggi già passati non compaiono come dosi non segnate. **[scelta]**
- Una terapia ha una sola dose. Se mattina e sera sono diverse, si creano due terapie. **[scelta]**
- La modifica chiude la versione attuale e ne apre una nuova. L'utente sceglie da quando vale e rivede le prossime dosi: così una dose già presa in anticipo non ricompare senza che se ne accorga. Le dosi già segnate o rimandate restano legate alla versione vecchia.
- "Termina" chiude la terapia. Lo storico resta.

### Inventario (forma semplice)
- Elenco dei medicinali in ordine alfabetico, con scorta e prima scadenza. Dettaglio con confezioni.
- Aggiunta e modifica di medicinali e confezioni, solo a mano.

### Altro
- Profili: aggiungere, modificare, eliminare.
- Backup: esporta e importa.
- Notifiche: la pagina di prova della fase 1, invariata.

## 4. Regole sugli orari

- Fuso Europe/Rome, anche se il telefono è impostato su un altro.
- Frequenze: ogni giorno, giorni della settimana, giorni alterni a partire dall'inizio, una volta al mese, ogni X ore, al bisogno. Tutte accettano una data di fine, compresa.
- **Orario nell'ora saltata:** passa alle 3:00. La regola predefinita di `Temporal` darebbe 3:30 per le 2:30, quindi il caso va gestito a parte.
- **Orario nell'ora ripetuta:** vale la prima delle due occorrenze. **[scelta]**
- **Mese corto:** l'ultimo giorno del mese.
- **Ogni X ore:** X intero, ore reali trascorse, prima dose scelta dall'utente.
  - *Dall'orario previsto:* prima dose + n × X ore. I ritardi non spostano nulla.
  - *Dall'orario effettivo:* c'è una sola dose aperta alla volta, e la successiva si calcola quando viene segnata. Se è saltata, si conta dall'orario previsto **[scelta]**. Si può annullare solo l'ultima dose registrata **[scelta]**.

## 5. Regole su scorte e scadenze

- Ogni medicinale ha una sola unità, scelta dall'utente: compresse, capsule, bustine, fiale, ml, gocce, applicazioni o un testo libero. Dosi e confezioni usano quella. Non esistono conversioni.
- Contare la scorta è facoltativo per ogni medicinale. Senza conteggio restano le scadenze.
- L'unità non si cambia più quando esistono terapie o confezioni, perché cambierebbe il significato dei numeri.
- Quantità in millesimi interi. Si accettano la virgola e al massimo tre decimali.
- La dose scala dalla confezione non scaduta che scade prima e, se non basta, prosegue con la successiva.
- Se la scorta valida non basta, la dose si registra comunque: l'app scala ciò che c'è e avvisa di quanto manca. Se non c'è nulla o è tutto scaduto, non scala nulla.
- La scadenza è obbligatoria, con mese e anno oppure data completa. Con il solo mese vale l'ultimo giorno **[scelta]**. Il giorno di scadenza la confezione è ancora valida, dal giorno dopo è scaduta.
- La validità si valuta nel giorno in cui si segna la dose. Correggere l'ora dopo non ricalcola la scorta.
- La quantità residua si può correggere a mano.
- **Avviso scorte:** l'app simula i prossimi 7 giorni di tutte le terapie che usano il medicinale, tenendo conto delle confezioni che scadono nel frattempo. Avvisa se non bastano. Per le terapie contate dall'orario effettivo suppone che le dosi siano prese in orario. Al bisogno vale la soglia scelta dall'utente.
- **Avviso scadenze:** a 30 e a 7 giorni, e per le confezioni scadute. In questa fase solo dentro l'app.

## 6. Dati

IndexedDB `armadietto`, versione 1, tramite `idb`. Il database di prova della fase 1 resta separato e non viene toccato.

| Archivio | Campi |
|---|---|
| `profili` | id, nome, tipo, colore |
| `medicinali` | id, nome, principio attivo, a cosa serve, categoria, note, forma, unità, conta scorta, codice AIC, soglia, archiviato |
| `confezioni` | id, medicinale, scadenza, lotto, quantità iniziale e residua (vuote senza conteggio), rimossa |
| `terapie` | id, serie, profilo, medicinale, dose, frequenza, valida da, valida fino a |
| `dosi` | id, terapia, previsto, effettivo, stato (aperta, presa, saltata), rimandata a, quantità, scarichi per confezione, quantità mancante |
| `impostazioni` | ultimo backup, versione |

- La serie collega le versioni successive della stessa terapia.
- Le dosi previste si calcolano; nell'archivio finiscono solo quelle toccate dall'utente.
- L'identificativo di una dose è ricavato, quindi unico: terapia con data e ora locali per gli orari fissi, terapia con numero progressivo per "ogni X ore", casuale al bisogno.
- Stato della dose e scorte cambiano nella **stessa transazione**, che prima rilegge lo stato. Un secondo tocco trova la dose già presa e non fa nulla.
- L'archivio `promemoria` della specifica arriverà nella fase 3, con una migrazione da approvare allora.

**Eliminazioni [scelta]**
- Profilo: dopo conferma con il numero di elementi coinvolti, elimina anche le sue terapie e dosi. Le scorte non cambiano.
- Medicinale: si elimina solo se nessuna terapia lo usa o l'ha usato, altrimenti si archivia.
- Confezione: viene nascosta, non cancellata, così annullare una dose vecchia resta esatto.

## 7. Backup

- File `armadietto-AAAA-MM-GG.backup.json`, non cifrato, con formato, versione, data e tutti gli archivi. Il codice di accesso non è incluso. L'app avvisa che contiene dati sanitari.
- L'esportazione usa la condivisione del telefono o, se manca, lo scaricamento.
- L'importazione **sostituisce** tutti i dati, non li unisce. Prima controlla l'intero file, poi mostra data e contenuto, propone di esportare i dati attuali e chiede conferma. Un file non valido, o di una versione più recente dell'app, viene rifiutato senza modificare nulla.
- Promemoria nell'app dopo 30 giorni dall'ultima esportazione, o se ci sono dati e non è mai stata fatta.

## 8. Consegna 2

- **Inventario:** ricerca per nome e principio attivo, filtri per categoria, in scadenza (entro 30 giorni) e scaduti.
- **Storico:** dosi per giorno, con filtro per profilo, comprese quelle non segnate. Da qui si possono segnare, correggere o annullare le dosi passate.

## 9. Costruzione

- Interfaccia in Preact. Regole in `src/dominio/`, senza dipendenze da interfaccia o database; accesso ai dati in `src/dati/`; schermate in `src/schermate/`.
- Dipendenze nuove, già approvate in `SPEC.md`: `preact`, `idb`, `temporal-polyfill`. Nessun'altra.
- L'app si apre senza codice di accesso. La prova delle notifiche passa in una pagina propria con la logica attuale; il service worker deve servirla anche offline, perché oggi restituisce sempre la pagina principale.
- Il server non cambia.
- L'app chiede al browser di conservare i dati in modo permanente (`navigator.storage.persist`).
- Aspetto: colori attuali, pulsanti di almeno 44 px, stati mai distinti solo dal colore. Nessuna animazione in questa fase.

**Test**
- Vitest: ogni frequenza, cambi dell'ora di marzo e ottobre, mesi corti e anno bisestile, mezzanotte, versioni di terapia, scalo su più confezioni, ripristino, scadenze, simulazione dei 7 giorni, lettura delle quantità, controllo del backup.
- Playwright: percorso completo dal profilo alla dose, doppio tocco, annullamento, uso offline, esportazione e reimportazione con dati identici. Le transazioni si provano qui, nel browser vero, senza aggiungere dipendenze.
- I test della fase 1 devono continuare a passare. Quelli nel browser cambiano solo l'indirizzo della pagina.
- Solo dati inventati.

**Da provare sul telefono, solo dall'utente:** segnare e annullare dosi, uso in modalità aereo, esportazione e importazione, su iPhone e su Android.

## 10. Lasciato a chi costruisce

Componenti, stile dei dettagli, testi dei messaggi, struttura interna dei file, aggiornamento dello stato nell'interfaccia.

## 11. Da ricordare

- `gsap` è indicato in `CLAUDE.md` per le animazioni, ma non è tra le dipendenze approvate: chiedere l'ok prima della fase 5.
- Finché non arriva la fase 3, l'app non avvisa quando è ora di una dose: va detto chiaramente nella schermata Oggi.
