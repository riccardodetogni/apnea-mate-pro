# Fix: eventi a Lanzarote mostrati come "Canarie" e non trovati sulla mappa

## Cosa succede davvero

Ho controllato i dati e il codice.

- I 5 eventi dell'utente **hanno le coordinate giuste** (29.0397, -13.6363 = Lanzarote) e sono sulla mappa. Il problema è che sono tutti **esattamente nello stesso punto**: la mappa li separa solo di ~20 metri, quindi a qualsiasi zoom utile sembrano un unico pin. Quello di Gran Canaria ha coordinate diverse (Las Palmas) e quindi si vede staccato.
- Il testo salvato è **"Canarie"** invece di "Lanzarote": il campo di ricerca località prende il risultato di Nominatim e, quando non c'è città/paese, ripiega sulla regione. Per l'isola di Lanzarote Nominatim non restituisce una città, quindi resta solo lo stato "Canarie".
- Conseguenza pratica: cercando "Lanzarote" nella barra di ricerca della mappa non esce nulla, perché la ricerca confronta titolo/località/descrizione e la località salvata è "Canarie".

## Cosa cambio

1. **Etichetta località più precisa** (`LocationAutocomplete`)
   - Chiedere a Nominatim anche i campi isola/quartiere e comporre l'etichetta dal nome più specifico disponibile: `island` / `city` / `town` / `village` / `municipality` / `county`, poi regione, poi nazione se serve.
   - Nel menu a tendina mostrare, sotto l'etichetta breve, l'indirizzo completo restituito (grigio, piccolo) così l'utente capisce quale risultato sta scegliendo.
   - Risultato: scrivendo "Lanzarote" si selezionerà "Lanzarote, Canarie".

2. **Correzione dati esistenti**
   - Aggiornare i 5 eventi con località "Canarie" e coordinate di Lanzarote a **"Lanzarote, Canarie"** (nessuna modifica alle coordinate).

3. **Pin sovrapposti più leggibili sulla mappa**
   - Aumentare la separazione dei marker che condividono le stesse coordinate in funzione dello zoom, così più eventi nello stesso punto diventano toccabili singolarmente invece di sembrare un pin solo.

4. **Ricerca sulla mappa più tollerante**
   - Includere nel confronto anche il titolo del gruppo/organizzatore già disponibile e normalizzare accenti, così ricerche come "lanzarote" o "canarie" trovano gli stessi elementi.

## Dettagli tecnici

- `src/components/ui/LocationAutocomplete.tsx`: estendere `NominatimResult.address` con `island`, `archipelago`, `country`; riscrivere `formatResult` con la nuova priorità; riga secondaria con `display_name` troncato.
- Migrazione dati: `UPDATE public.events SET location = 'Lanzarote, Canarie' WHERE location = 'Canarie' AND latitude = 29.0397081;` (stessa verifica su `courses` e `sessions`/`spots` se presenti record analoghi).
- `src/components/spots/SpotMap.tsx`: `computeOffsets` con raggio calcolato dallo zoom corrente e ricalcolo su evento `zoomend`.
- `src/pages/Spots.tsx`: normalizzazione stringhe (rimozione accenti/lowercase) in `matchesQuery`.
