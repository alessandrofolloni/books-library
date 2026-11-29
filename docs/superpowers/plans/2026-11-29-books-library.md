# Books Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PWA personale per catalogare libri, con login email, dati su Firestore e ricerca offline.

**Architecture:** Sito statico (ES modules, nessuna build) servito da GitHub Pages. Firebase Auth e Firestore con cache persistente. Logica pura (ricerca, filtri, sanitizzazione) in moduli testati con `node --test`.

**Tech Stack:** HTML/CSS/JS vanilla, Firebase JS SDK 10.12.2 da `https://www.gstatic.com/firebasejs/10.12.2/`, Node 22 per i test.

**Spec:** `docs/superpowers/specs/2026-11-29-books-library-design.md`

## Global Constraints
- Nessuna dipendenza npm. `package.json` serve solo per `"type": "module"` e lo script `test`.
- Tutti i percorsi sono relativi (il sito è servito sotto `/books-library/`).
- UI in italiano.
- Niente commit e push (preferenza dell'utente): i passi di commit sono omessi.
- Campi `book`: `title, author, owned, wishlist, status, location, rating, notes, createdAt, updatedAt`.
- Limiti: title 1–300, author ≤200, location ≤200, notes ≤2000, rating intero 1–5 oppure null, status in `none|to_read|reading|read`.

## Review Focus
1. Scrittura offline: la UI non deve bloccarsi (nessun `await` sulle scritture).
2. Input sporco (spazi, titolo vuoto, voto "0", wishlist con owned=true): `sanitizeBook` lo normalizza, mai un rifiuto dalle regole.
3. Ricerca con accenti, apostrofi ("L'amica geniale") e refusi deve trovare il libro.
4. Testi inseriti dall'utente con HTML (`<img onerror>`): resi sempre come testo, mai con innerHTML.
5. Firebase non configurato: l'app mostra un messaggio chiaro invece di una pagina bianca.

---

### Task 1: Ricerca e doppioni (`js/search.js`)
**Files:** Create `js/search.js`, `tests/search.test.js`, `package.json`

**Produces:**
- `normalize(s: string): string`: minuscolo, senza accenti, punteggiatura e apostrofi diventano spazi.
- `tokenize(s: string): string[]`: normalize, poi split, poi rimozione degli articoli `il lo la i gli le l un uno una the a an`.
- `editDistance(a, b): number`: distanza OSA (con trasposizioni).
- `searchBooks(books: Book[], query: string): Book[]`: ordinati per pertinenza. Query vuota restituisce `[]`.
- `findDuplicates(books: Book[], candidate: {title, author}, excludeId?: string): Book[]`

Punteggio per token: esatto 3, prefisso 2, fuzzy 1 (lunghezza ≥4 con distanza ≤1, lunghezza ≥8 con distanza ≤2). Ogni token della query deve avere un match, altrimenti il libro è escluso. A parità di punteggio si ordina per titolo.

Doppione: chiave titolo (`tokenize(title).join(' ')`) uguale, oppure distanza ≤2 con chiave di almeno 8 caratteri. Gli autori devono essere compatibili: uno dei due è vuoto, oppure le chiavi sono uguali.

- [ ] Test: `normalize("L'Amica Geniale!") === "l amica geniale"`; `tokenize("Il nome della rosa")` → `["nome","della","rosa"]`; `editDistance("promesi","promessi") === 1`; `editDistance("ab","ba") === 1`; "amica genial" trova "L'amica geniale"; "promesi sposi" trova "I promessi sposi"; "umbreto" trova autore "Umberto Eco"; "zzz" non trova nulla; un match esatto si ordina prima di un prefisso; i doppioni rilevano "il nome della rosa" contro "Nome della Rosa"; escludono `excludeId`; non segnalano quando gli autori sono entrambi presenti e diversi.
- [ ] `npm test` → FAIL
- [ ] Implementare
- [ ] `npm test` → PASS

### Task 2: Modello e filtri (`js/books.js`)
**Files:** Create `js/books.js`, `tests/books.test.js`

**Produces:**
- `TABS: {id, label}[]`: `all` Tutti, `owned` Ho, `reading` Sto leggendo, `read` Letti, `wishlist` Da comprare.
- `filterByTab(books, tabId): Book[]`: owned → `owned`; reading/read → `status`; wishlist → `!owned && wishlist`.
- `sanitizeBook(input): BookFields | null`: trim e taglio ai limiti; `null` se il titolo è vuoto. Con `owned` true, `wishlist` diventa false. `rating` intero 1–5, altrimenti null. Status sconosciuto diventa `none`.
- `sortByTitle(books): Book[]`: confronto `localeCompare('it')` sulla chiave normalizzata.

- [ ] Test sui casi della Review Focus #2, più `filterByTab` per ogni tab.
- [ ] FAIL, implementare, PASS.

### Task 3: Firebase (`js/firebase-config.js`, `js/firebase.js`, `firestore.rules`)
**Produces (`js/firebase.js`):**
- `isConfigured(): boolean`
- `onUser(cb: (user|null) => void)`, `signIn(email, pw)`, `signUp(email, pw)`, `resetPassword(email)`, `signOutUser()`: tutte Promise, con errori tradotti da `authErrorMessage(err): string`.
- `watchBooks(uid, cb: ({books, pending, fromCache}) => void): unsubscribe`, con `includeMetadataChanges: true`.
- `saveBook(uid, id|null, fields): string`: restituisce l'id. Non attende il server; gli errori arrivano a `onWriteError`.
- `deleteBook(uid, id)`, `onWriteError(cb)`.

Firestore inizializzato con `persistentLocalCache({ tabManager: persistentMultipleTabManager() })`. Le regole rispecchiano `sanitizeBook`; `createdAt` è immutabile negli update.

- [ ] Verifica: `node --check` sui file. La verifica reale avviene dopo la configurazione dell'utente.

### Task 4: UI (`index.html`, `css/styles.css`, `js/app.js`)
- Schermata auth (login, registrazione, reset) e schermata principale: barra di ricerca sticky, tab con conteggi, lista di card, FAB "+", `<dialog>` per il form, menu con esporta JSON ed esci.
- Con ricerca attiva: risultati su tutti i libri. Il banner dice "Ce l'hai" / "Nella lista da comprare" / "Non ce l'hai", con le azioni di aggiunta precompilate.
- Chip di stato: offline e "N modifiche in attesa".
- DOM costruito solo con `textContent` e `createElement`.
- [ ] Verifica: smoke test con Playwright usando un mock, la schermata "configura Firebase" e un render senza errori in console.

### Task 5: Offline e PWA (`sw.js`, `manifest.webmanifest`, `icons/`)
- Precache della shell. Same-origin: stale-while-revalidate. `www.gstatic.com`: cache-first. Tutto il resto passa direttamente alla rete. L'activate elimina le cache vecchie.
- Manifest con `start_url: "./"`, `display: standalone`, icone 192/512 e apple-touch-icon 180.
- [ ] Verifica: Playwright carica la pagina, va offline e ricarica: la shell viene renderizzata.

### Task 6: README
- Setup Firebase da iPhone passo-passo, regole, domini autorizzati, GitHub Pages, installazione sulla home, disattivazione della registrazione.
