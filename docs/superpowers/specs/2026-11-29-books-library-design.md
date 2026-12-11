# Books Library: design

## Scopo
Web app personale per catalogare libri. Usata all'inizio da una persona sola, ma con struttura generica (più utenti, dati separati). Domanda chiave: in libreria, dal telefono e anche con segnale scarso, il proprietario deve capire subito se ha già un libro o se può comprarlo.

## Obiettivi
- Tracciare libri posseduti, letti, in lettura e da comprare.
- Ricerca rapida e tollerante (maiuscole, accenti, articoli, refusi).
- Dati salvati nel cloud e sincronizzati su tutti i dispositivi.
- Uso affidabile anche offline: consultazione, ricerca e modifiche, sincronizzate al ritorno della rete.
- Login con email.
- Design moderno, semplice, mobile-first.

## Non-obiettivi (per ora)
- Ricerca per ISBN o copertine da servizi esterni.
- Condivisione di librerie tra utenti.
- Import da Goodreads o altri servizi.
- Interfaccia multilingua: solo italiano.

## Anti-obiettivi
- Perdere dati.
- Dati di un utente visibili ad altri.
- Ricerca che fallisce offline o su piccole differenze di scrittura.

## Approcci valutati
1. **Firebase (Firestore + Auth + Hosting): SCELTO.** Cache offline integrata, nessuna pausa per inattività, piano gratuito ampio, poco codice.
2. Supabase (Postgres + Auth). Scartato: sul piano gratuito il progetto va in pausa dopo circa 7 giorni di inattività e l'offline va scritto a mano.
3. Backend proprio (Node + DB). Scartato: più codice da mantenere, gli hosting gratuiti si addormentano e l'offline va scritto a mano.

## Architettura
- Frontend statico in HTML, CSS e JS (ES modules), senza build. Firebase JS SDK modulare caricato dalla CDN ufficiale `gstatic.com`, con versione fissata.
- **Auth:** email + password, con registrazione, login, logout e reset password. La sessione persiste sul dispositivo e funziona anche offline.
- **Firestore:** `users/{uid}/books/{bookId}`.
- **Regole di sicurezza:** lettura e scrittura solo se `request.auth.uid == uid`, più una validazione di base dei campi (tipi, lunghezze, valori ammessi).
- **Hosting:** GitHub Pages (repo pubblico, gratuito, configurabile da iPhone). Firebase Hosting scartato perché il deploy richiede la CLI da computer. Tutti i percorsi sono relativi, perché il sito è servito sotto `/books-library/`.

## Modello dati (`book`)
| Campo | Tipo | Note |
|---|---|---|
| `title` | string | obbligatorio |
| `author` | string | opzionale |
| `owned` | bool | ce l'ha fisicamente |
| `wishlist` | bool | "da comprare", ha senso solo se `owned = false` |
| `status` | `none` \| `to_read` \| `reading` \| `read` | stato di lettura |
| `location` | string | opzionale (es. "Salotto, scaffale 2") |
| `rating` | int 1–5 \| null | opzionale |
| `notes` | string | opzionale |
| `createdAt`, `updatedAt` | timestamp | |

Possesso e lettura sono indipendenti: un libro può essere letto ma non posseduto, oppure posseduto ma non letto.

## Interfaccia
- **Barra di ricerca sempre in alto.** Ogni risultato mostra un badge chiaro ("Ce l'hai", "Nella lista da comprare", "Non ce l'hai") con stato e posizione. Se non trova nulla offre "Aggiungi" o "Aggiungi a da comprare", con il testo cercato già precompilato.
- **Viste:** barra di navigazione fissa in basso, in stile iOS, con icone: Tutti · Ce l'ho · In lettura · Letti · Da comprare. Toccare una vista azzera la ricerca.
- **Libri:** lista alfabetica con intestazioni per lettera. Ogni riga ha:
  - una copertina generata (colore derivato dal titolo e iniziali); tratteggiata se il libro non è posseduto;
  - titolo e autore;
  - una riga meta con lo stato colorato (con pallino), le stelle e la posizione.

  Niente badge. Un tocco apre la modifica.
- **Ordinamento:** il selettore "Ordina" sotto la ricerca (nascosto mentre si cerca), salvato per dispositivo, offre:
  - Titolo A–Z, con intestazioni per lettera;
  - Autore, raggruppato per autore e ordinato per cognome (assunto come ultima parola del nome); maiuscole, accenti e spazi non contano; "Senza autore" in fondo;
  - Aggiunti di recente;
  - Valutazione, dalle 5 stelle in giù; "Senza voto" in fondo.

  Nel modulo, il campo autore suggerisce gli autori già presenti.
- **Tema:** Automatico / Chiaro / Scuro, scelto nel menu e salvato per dispositivo (localStorage). Viene applicato prima del rendering per evitare il lampo di colore.
- **Inserimento:** pulsante "+" che apre un form con titolo (obbligatorio) e i campi opzionali.
- **Doppioni:** prima di salvare, avviso se esiste un libro simile (titolo normalizzato e autore). Il salvataggio resta possibile comunque.
- **Grafica:** tema chiaro/scuro automatico, layout responsive, aspetto "app" su telefono.
- **Indicatore offline:** mostra quando si è offline e quante modifiche sono in attesa di sincronizzazione.
- **Esporta JSON:** backup manuale dei dati.
- **Esporta Excel:** un `.xlsx` vero (non CSV, che dà problemi con il separatore italiano, gli accenti e le formule), generato senza librerie (`js/xlsx.js`, zip non compresso). Contiene tutti i libri ordinati per autore e titolo, con intestazione in grassetto e bloccata. Il testo è sempre inline, quindi un titolo che inizia con `=` non diventa una formula.
- **Segnala un problema:** dal menu si apre Mail con il messaggio e i dettagli tecnici, indirizzato allo sviluppatore.

## Ricerca
- Normalizzazione: minuscolo, rimozione accenti (NFD), rimozione punteggiatura, rimozione degli articoli iniziali (italiani e inglesi).
- Match su titolo e autore insieme: ogni parola cercata deve trovare una parola corrispondente (per prefisso, o entro distanza di edit 1 se lunga almeno 4 caratteri, 2 se almeno 8).
- Ordinamento per pertinenza: prima i match esatti, poi i prefissi, poi i match fuzzy.
- Eseguita in locale sui dati in cache: istantanea e funzionante offline. Va bene fino a qualche migliaio di libri.
- Implementazione propria e piccola (nessuna libreria), con unit test (`node --test`, zero dipendenze).

## Offline
- Firestore `persistentLocalCache` con multi-tab manager: dati in IndexedDB, letture dalla cache, scritture in coda e sincronizzate al ritorno della rete.
- Service worker che mette in cache l'app (HTML, CSS, JS, SDK Firebase), così l'app si apre anche senza rete.
- Manifest PWA, per installarla sulla home del telefono.
- Aggiornamenti: i file dell'app sono network-first, con fallback alla cache se si è offline o se la rete non risponde entro 3 secondi. Così ogni apertura online mostra l'ultima versione. Un cambio di service worker ricarica la pagina una volta. L'SDK Firebase, che ha un URL versionato e immutabile, è cache-first.
- Le scritture non vengono mai attese (`await`) nella UI: offline la promise di Firestore si risolve solo alla sincronizzazione.
- I dati vengono puliti prima della scrittura (`sanitizeBook`), seguendo le stesse regole del server. Una scrittura offline rifiutata dalle regole verrebbe infatti annullata in silenzio alla sincronizzazione.

## Criticità note
- **Primo accesso:** su ogni dispositivo il primo accesso deve avvenire online (login e download iniziale).
- **iOS Safari:** può svuotare la cache locale se l'app non viene usata per diverse settimane. I dati restano nel cloud, ma serve di nuovo la rete per riscaricarli. Con l'app installata sulla home il rischio è minore.
- **Conflitti:** se lo stesso libro viene modificato offline su due dispositivi, vince l'ultima scrittura sincronizzata. Accettabile per un uso personale.
- **Registrazione aperta:** chiunque abbia l'URL può creare un account. Vede solo i propri dati, ma consuma la quota gratuita. La registrazione si può disattivare dalla console Firebase.
- **Config Firebase nel frontend:** le chiavi sono pubbliche per design. La sicurezza la garantiscono le regole Firestore e i domini autorizzati.
- **Backup:** il piano gratuito non ha backup automatici. Per questo c'è l'esportazione JSON manuale.

## Struttura file
```
index.html
manifest.webmanifest
sw.js
css/styles.css
js/firebase-config.js   # da compilare con i dati del progetto Firebase
js/firebase.js          # init, auth, CRUD
js/search.js            # normalizzazione, ricerca, doppioni (funzioni pure)
js/books.js             # tab/filtri e sanitizeBook (funzioni pure)
js/app.js               # UI e stato
icons/
firestore.rules         # da incollare nella console Firebase
package.json            # solo per `npm test`
tests/*.test.js
README.md               # setup Firebase passo-passo e deploy
```

## Lasciato a chi implementa
- Dettagli visivi (palette, spaziature, icone), purché resti semplice e moderno.
- Microcopy dei testi UI.
