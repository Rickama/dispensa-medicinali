# Fase 2, consegna 2: piano di lavoro

> **Per chi esegue:** usare superpowers:executing-plans, un compito alla volta, con il test prima del codice.

**Obiettivo:** trovare subito un medicinale e rivedere o correggere le dosi dei giorni passati.

**Progetto:** `docs/superpowers/specs/2026-12-25-fase-2-base-design.md`, sezione 8. Valgono i vincoli della consegna 1: nessuna dipendenza nuova, archivi e server invariati.

## Compito 1: regole
- `src/dominio/inventario.ts`: `filtra(medicinali, confezioni, filtro, oggi): Medicinale[]` con `Filtro {testo, categoria, stato}`; `categoria` e `stato` vuoti non filtrano; `stato` è `inScadenza` (entro 30 giorni) o `scaduti`. La ricerca guarda nome e principio attivo e ignora maiuscole e accenti. Confezioni rimosse o vuote non contano.
- `src/dominio/oggi.ts`: `dosiDelGiorno(terapie, dosi, data): VoceOggi[]`, comprese le dosi non segnate e quelle al bisogno registrate.

## Compito 2: segnare una dose passata
- `segna(..., adesso, effettivo?)`: l'orario effettivo non può essere futuro. La scorta si scala secondo la validità di oggi, come da progetto.
- Nello storico "Presa" chiede l'ora, partendo da quella prevista: registrare l'ora attuale per una dose di giorni fa sarebbe sbagliato.

## Compito 3: schermate
- Inventario: campo di ricerca e due menu. I filtri restano quando si torna dal dettaglio.
- `src/schermate/Storico.tsx`: giorno precedente e successivo, scelta della data, filtro per profilo. Nessun giorno futuro. Si apre da Oggi e da Altro.

## Casi da provare
Ricerca senza risultati; dose non segnata di giorni fa segnata con l'ora scelta; ora futura rifiutata; terapia terminata ancora visibile nello storico; filtro per profilo.
