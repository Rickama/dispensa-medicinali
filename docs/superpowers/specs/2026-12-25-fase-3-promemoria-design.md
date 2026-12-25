# Fase 3: promemoria. Progetto

Data: 25 dicembre 2026. Stato: **approvato dall'utente il 25 dicembre 2026**.

Completa `SPEC.md`, che resta valida. Le scelte di Claude sono segnate con **[scelta]**.

## 1. Scopo

Avvisare a ogni dose, con l'app chiusa e il telefono bloccato, su iPhone e su Android. Ogni telefono ha i propri dati e i propri promemoria.

**Sarebbe un fallimento se** un avviso mancasse senza che l'app lo segnali, se dicesse di prendere una dose già segnata, o se nomi e medicinali arrivassero al server.

**Fuori da questa fase:** sincronizzazione tra telefoni, segnare la dose direttamente dalla notifica, suoni personalizzati, scelta degli orari degli avvisi.

## 2. Approcci

| Approccio | Pro | Contro |
|---|---|---|
| **Un avviso per dose (scelto dall'utente)** | Ogni dose è ben distinta | Più notifiche insieme, più lavoro per il server |
| Un avviso per orario | Meno rumore, più leggero | Con molte dosi il testo può essere tagliato |

## 3. Cosa vede l'utente

| Avviso | Quando | Testo |
|---|---|---|
| Dose | All'orario previsto, o a quello rimandato | "Persona A · 08:00", poi "Medicinale X, 1 compressa" |
| Richiami | 5, 10 e 15 minuti dopo, se non è segnata (all'inizio era uno solo dopo 30 minuti, cambiato dall'utente il 25 dicembre 2026) | "Non ancora segnata: Medicinale X, 1 compressa" |
| Scorte e scadenze | Alle 9:00, solo se c'è qualcosa di nuovo | Un solo riepilogo |
| Rinnovo | Alle 9:00, quando restano 7 giorni di promemoria | "Apri Armadietto con la rete: i promemoria finiscono il …" |

- Ogni richiamo prende il posto dell'avviso precedente, così non si accumulano. **[scelta]**
- Toccando una notifica si apre Oggi.
- Segnare o saltare una dose toglie i suoi avvisi. Rimandarla li sposta. Annullare li rimette, se l'orario è ancora futuro.
- Se la dose risulta già segnata quando arriva l'avviso, il testo dice "già registrata". Se la terapia è cambiata nel frattempo, dice che il promemoria non è più valido. Una notifica va mostrata comunque, perché iOS può revocare il permesso a chi non lo fa.
- Terapie contate dall'orario effettivo: esiste solo l'avviso della dose aperta. Il successivo nasce quando la si segna. Se la si segna offline, il successivo parte solo al ritorno della rete con l'app aperta: la riga di stato in Oggi lo segnala.
- Terapie al bisogno: nessun avviso.
- Se i dati sul telefono non si leggono, compare un testo generico con l'orario: "Promemoria delle 08:00. Apri l'app."

### Stato sempre visibile
In Oggi, al posto della nota attuale, una riga dice come stanno i promemoria:
- "Promemoria attivi fino al 24/01"
- "! Promemoria non attivi su questo telefono", con il collegamento per attivarli
- "! Promemoria non aggiornati: serve la rete"

Un cambiamento fatto senza rete non raggiunge il server: finché l'app non torna online restano validi gli avvisi di prima.

### Schermata Notifiche, in Altro
Sostituisce la pagina di prova della fase 1. **[scelta]**
- Codice di accesso, chiesto una volta per telefono. Sull'iPhone si riusa quello già inserito.
- Attivazione delle notifiche.
- "Prova tra 2 minuti".
- Registro degli ultimi avvisi: previsto, inviato, ricevuto. Serve a controllare l'affidabilità.
- La generazione delle chiavi resta in una pagina separata, per il caso in cui vadano rifatte.
- I testi di diagnosi della fase 1 spariscono.

## 4. Regole

- I promemoria coprono i prossimi 30 giorni e si ricalcolano a ogni modifica, all'apertura dell'app e al ritorno della rete.
- **Scadenze:** un avviso quando una confezione arriva a 30 giorni e uno quando arriva a 7.
- **Scorte:** un avviso il giorno in cui restano 7 giorni di terapia; al bisogno, quando si raggiunge la soglia. Lo stesso avviso non si ripete finché il problema non viene risolto. **[scelta]**
- **Attesa senza rete:** 12 ore, come provato nella fase 1. Una notifica molto vecchia rischia di confondere, e le dosi non segnate restano comunque visibili in Oggi. **[scelta]**
- **Molte dosi alla stessa ora:** ogni invio costa tempo di calcolo, e il piano gratuito ne concede 10 ms al minuto. Il server ne invia al massimo 5 al minuto, contando tutti i telefoni. Oltre, le altre arrivano nei minuti successivi: con 12 dosi alle 08:00 le ultime arrivano circa alle 08:03. Il numero va confermato misurando. **[scelta]**

## 5. Server

- Tabelle nuove: `telefoni` (identificativo casuale, iscrizione push) e `coda` (identificativo casuale, telefono, orario, stato di invio). Quelle della fase 1 restano dove sono: eliminarle richiederà un ok a parte.
- Il server vede solo identificativi casuali, orari, iscrizione e stato di invio. Non sa se un avviso riguarda una dose, una scorta o un rinnovo.
- Il telefono chiede l'elenco dei propri avvisi futuri, lo confronta con quelli giusti e invia solo le differenze. Se qualcosa si perde, il confronto successivo lo ripara.
- Ogni telefono può leggere e modificare solo la propria coda.
- Indirizzi ammessi: `*.push.apple.com` e `fcm.googleapis.com`, il servizio di Google. Su Android si usa Chrome.
- Presa in carico atomica, 5 tentativi e recupero dopo un'interruzione restano come nella fase 1. Un doppio invio dopo un'interruzione sostituisce la stessa notifica, non ne aggiunge una.
- Se l'iscrizione non è più valida, il telefono viene tolto e l'app lo segnala e la rinnova alla prima apertura.
- Gli avvisi già inviati si cancellano dopo 7 giorni.
- I secret restano gli stessi: nessuna azione in Cloudflare.

## 6. Dati sul telefono

- IndexedDB `armadietto` passa alla versione 2, con l'archivio nuovo `promemoria`: identificativo casuale, tipo, terapia e dose collegate, orario, ora di ricezione. **Gli archivi esistenti non cambiano.** L'approvazione di questo progetto vale come ok alla modifica dello schema.
- In `impostazioni` si aggiungono codice di accesso, identificativo del telefono, avvisi già mostrati e ultimo aggiornamento riuscito.
- Il backup non cambia formato e non contiene promemoria, codice o identificativo: dopo un'importazione i promemoria si ricalcolano.
- Il vecchio database di prova non viene cancellato.

## 7. Costruzione

- `src/dominio/avvisi-programmati.ts`: dai dati e dall'istante attuale ricava l'elenco esatto degli avvisi dei prossimi 30 giorni. È una regola pura, senza rete né database.
- `src/dominio/testi.ts`: compone il testo di una notifica nel momento in cui arriva.
- `src/dati/sincronia.ts`: confronta e aggiorna la coda. Una sola esecuzione alla volta; se i dati cambiano nel frattempo, riparte.
- Il service worker legge promemoria, dose e terapia e mostra il testo, entro 2 secondi o con il testo generico.
- Cifratura e firma restano quelle della fase 1. La firma si calcola una volta per telefono a ogni giro.
- Nessuna dipendenza nuova.

**Test**
- Regole: dosi di ogni frequenza, rinvio, dose segnata in anticipo, annullamento, orario effettivo, cambio dell'ora, secondo avviso oltre la mezzanotte, scorte e scadenze senza ripetizioni, rinnovo.
- Server: più telefoni separati, massimo per minuto, iscrizione scaduta di un solo telefono, indirizzi ammessi, richieste non valide.
- Browser: promemoria creati, spostati e tolti segnando le dosi; modifica offline recuperata al ritorno della rete; testo corretto alla ricezione, anche per una dose già segnata; aggiornamento dalla versione 1 dei dati senza perdite; nessun nome nelle richieste al server.
- Misura del tempo di calcolo con 5 invii.

**Prove sul telefono, solo dell'utente**, su iPhone e Android: dose ad app chiusa, secondo avviso, dose segnata prima dell'orario, dose rimandata, due dosi alla stessa ora, dopo la notte, senza rete, uso normale per almeno due giorni. Alla fine il valore CPU Time.

## 8. Limiti da conoscere

- L'avviso arriva circa 30 secondi dopo l'orario, come misurato nella fase 1.
- Con iOS, se il sistema non avvia l'app non compare nulla. Nelle prove non è mai successo.
- Android può ritardare le notifiche con il risparmio energetico attivo: va provato sul telefono reale.
- È un aiuto alla memoria, non un dispositivo medico: per una terapia in cui saltare una dose è pericoloso serve anche un secondo promemoria indipendente, come una sveglia.
