# Armadietto

Web app (PWA) in italiano, a uso familiare, per iPhone e Android: ricorda le terapie di persone e animali e tiene l'inventario dei medicinali con le scadenze.

I dettagli sono in `SPEC.md`: leggi la sezione che ti serve prima di lavorare su una funzione.

**Fase attuale: 4, scansione e foto (consegna 1, codici: pubblicata e provata su iPhone e S26; consegna 2, foto: pubblicata, da provare sui telefoni)**

Stato, esiti delle prove, problemi aperti e prossimi passi: `SPEC.md`, sezioni 17-20.

## Priorità
1. Correttezza di orari, dosi e scadenze
2. Velocità nel segnare una dose
3. Grafica 3D

## Regole da non violare mai
- L'app non propone, calcola o deduce mai un dosaggio: dosi e orari li inserisce l'utente.
- I dati letti da codice o foto si salvano solo dopo conferma in un modulo modificabile.
- Una confezione scaduta non viene mai scalata in automatico.
- Nomi di persone e medicinali non lasciano mai il telefono. Il server vede solo iscrizione push, identificativi casuali, orari e stato di invio.
- Le foto non vanno mai a servizi esterni.
- Il repository è pubblico: mai scrivere chiavi, codici, l'indirizzo dell'app o dati personali e sanitari reali in codice, test, esempi, documenti o commit.
- Chiavi e token non si chiedono in chat: li inserisce l'utente nei secret di Cloudflare.
- Niente loghi o grafiche dei marchi.
- Lavora solo in questo repository.

## Stack
- App: TypeScript, Vite, Preact, IndexedDB (`idb`), Three.js solo per la dispensa
- Server: Cloudflare Workers con cron ogni minuto e database D1
- Test: Vitest e Playwright
- Dipendenze approvate: `SPEC.md`, sezione 10

## Comandi
- `npm run dev`: build e avvio in locale di app e server (servono i secret in `.dev.vars`, mai nel repository)
- `npm test`: test automatici
- `npm run test:e2e`: percorsi nel browser
- `npm run build`: controllo dei tipi e build, con `npm run tipi` per i soli tipi

## Convenzioni
- Testi dell'app, documenti e commit in italiano.
- Le regole su orari, scorte e scadenze stanno in `src/dominio/`, senza dipendere da interfaccia o database, e hanno sempre un test.
- Fuso Europe/Rome. Cambio dell'ora e mesi corti: `SPEC.md`, sezione 4.
- Quantità in millesimi interi, mai decimali.

## Metodo di lavoro
- `superpowers` per progettare e sviluppare funzioni nuove.
- `threejs-skills` per il 3D e `gsap-skills` per le animazioni: sono scelte volute, non sostituirle.
- `ponytail` per tenere il codice semplice, senza togliere ciò che l'utente ha chiesto.
- Non rifare ciò che funziona già.

## Git
- Commit e push sul branch di lavoro sono liberi.
- Unire a `main` pubblica l'app: serve sempre l'ok dell'utente.

## Fermati e chiedi prima di
- cancellare file o dati
- aggiungere dipendenze non approvate
- cambiare lo schema dei dati dopo la fase 2
- unire a `main` o pubblicare
- attivare servizi a pagamento
- passare alla fase successiva

Se lo stesso problema resiste a 3 tentativi, fermati e spiega cosa hai provato.

## A fine fase
1. Scrivi in breve cosa funziona, l'esito reale dei test e cosa resta aperto.
2. Indica cosa provare sull'iPhone e aspetta l'ok. Notifiche, scansione e fluidità del 3D le conferma solo l'utente.
3. Dopo l'ok aggiorna la fase attuale qui e le decisioni cambiate in `SPEC.md`, poi chiedi se unire a `main`.

Non aggiungere funzioni non richieste: proponile a fine fase.
