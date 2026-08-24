# Fix: gruppi e sessioni mancanti (con liste più veloci)

## Problema confermato

Le query caricano al massimo 30 record. In database ci sono 34 gruppi pubblici e 43 sessioni attive future, quindi gli elementi oltre la trentesima posizione non arrivano mai all'app: tra i gruppi mancano Apnea Village, Apnea Clan ASD, One Breath ASD, Biella Apnea ASD; tra le sessioni mancano gli "Allenamento indoor" in piscina a Biella di ottobre e le "Amed week" di novembre.

(La sessione allo spot Y-40 deep pool è del 10/06/2026: è passata, quindi è correttamente nascosta.)

## Approccio

Due livelli, così togliamo il tetto senza rallentare l'app:

**1. Anteprime in Community** — i caroselli continuano a caricare pochi elementi (12), come oggi. Nessun impatto sulle prestazioni della home.

**2. Pagine "vedi tutto"** (Gruppi, Tutte le sessioni, Eventi, Corsi) — caricamento progressivo a pagine da 24 elementi con pulsante/scroll "carica altri", finché la lista è completa. Niente più elementi invisibili, e la prima schermata resta leggera.

**3. Filtri coerenti** — nelle pagine con filtri (data, spot, prezzo, "vicino a me") il filtro deve valere su tutto l'elenco, non solo sulla pagina caricata: quando un filtro è attivo la pagina completa il caricamento delle pagine restanti prima di filtrare, così i risultati non risultano parziali.

## Miglioramenti di prestazione inclusi

- Selezione delle sole colonne necessarie invece di `select("*")`, per ridurre il peso della risposta.
- Query di arricchimento (membri, tag, ruoli, partecipanti) eseguite in parallelo invece che in sequenza, e limitate agli ID della pagina appena caricata.
- Conteggi membri/partecipanti calcolati lato database con query aggregate invece di scaricare tutte le righe e contarle nel browser: oggi per contare i membri vengono scaricate tutte le righe di `group_members` dei gruppi in lista.
- Cache React Query con `staleTime` di 60 secondi e `placeholderData` sulle pagine successive, per evitare refetch e sfarfallii durante la navigazione.
- Le sottoscrizioni realtime invalidano la lista con un piccolo debounce, invece di rilanciare tutte le query a ogni singolo evento.

## Dettagli tecnici

- `src/hooks/useGroups.ts` e `src/hooks/useSessions.ts`: da `useQuery` con `.limit(30)` a `useInfiniteQuery` con `.range(from, to)` (pagina 24) e `getNextPageParam` basato sul numero di righe restituite. Le funzioni di fetch accettano un parametro `pageSize`/`limit` così Community può richiedere solo l'anteprima.
- Stessa modifica per `src/hooks/useEvents.ts` e `src/hooks/useCourses.ts`, oggi anch'essi con `.limit(30)` (sotto soglia ora, ma stesso bug latente).
- Conteggi: RPC `security definer` (o viste aggregate) che restituiscono `group_id/session_id -> count` per gli ID richiesti, al posto del download completo di `group_members` e `session_participants`. Lo stato di appartenenza dell'utente resta una query separata filtrata su `user_id`.
- Indici di supporto su `sessions(status, date_time)`, `group_members(group_id, status)`, `session_participants(session_id, status)` se non già presenti, verificati con `EXPLAIN` prima e dopo.
- `Groups.tsx`, `AllSessions.tsx`, `AllEvents.tsx`, `AllCourses.tsx`: sentinella `IntersectionObserver` per il caricamento progressivo più fallback a pulsante "Carica altri"; quando un filtro è attivo si richiama `fetchNextPage` finché `hasNextPage` è falso.
- Nessuna modifica alle regole RLS o alla visibilità dei dati.

## Verifica

- Contare i gruppi mostrati nella tab Gruppi: devono essere 34, con Apnea Clan ASD e Biella Apnea ASD presenti.
- Contare le sessioni in "Tutte le sessioni": devono essere 43, con gli "Allenamento indoor" di ottobre a Biella.
- Confronto dei tempi di caricamento prima/dopo su Community e sulle pagine liste.
