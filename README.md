# Libreria

Web app personale per tenere traccia dei libri: quelli che hai, che hai letto, che stai leggendo e che vuoi comprare.
Funziona da telefono e computer, anche offline, e i dati sono salvati nel cloud (Firebase).

## Configurazione (si fa tutto da iPhone, in Safari)

### 1. Crea il progetto Firebase
1. Apri **console.firebase.google.com** e accedi con un account Google.
2. **Crea un progetto** (o "Aggiungi progetto"), chiamalo ad esempio `libreria`. Google Analytics puoi disattivarlo. Conferma.

### 2. Attiva il login con email
1. Nel menu: **Build (Crea) → Authentication → Inizia**.
2. Scheda **Metodo di accesso** (Sign-in method) → **Email/password** → attiva il primo interruttore → **Salva**.

### 3. Crea il database
1. **Build → Firestore Database → Crea database**.
2. Località: scegline una europea, ad esempio `europe-west8 (Milano)`. Dopo non si può più cambiare.
3. Modalità: **produzione** → Crea.
4. Scheda **Regole**: cancella tutto, incolla il contenuto del file [`firestore.rules`](firestore.rules) → **Pubblica**.

### 4. Collega l'app
1. Icona ingranaggio → **Impostazioni progetto** → in basso **Le tue app** → icona web **`</>`**.
2. Nickname: `Libreria`. **Non** spuntare Firebase Hosting → **Registra app**.
3. Compare un blocco `const firebaseConfig = { ... }`: copia quei valori in [`js/firebase-config.js`](js/firebase-config.js).
   Sono valori pubblici per design: la protezione dei dati la fanno le regole del passo 3.

### 5. Pubblica il sito (GitHub Pages)
1. Su github.com, nel repository: **Settings → Pages**.
2. **Source:** "Deploy from a branch" → scegli il branch con il codice e la cartella **/(root)** → **Save**.
3. Dopo circa un minuto il sito è su `https://<utente>.github.io/books-library/`.
4. Torna in Firebase: **Authentication → Impostazioni → Domini autorizzati → Aggiungi dominio** → `<utente>.github.io`.

### 6. Installa sull'iPhone
1. Apri il sito in **Safari** (online) e registrati.
2. Pulsante **Condividi → Aggiungi alla schermata Home**.
3. Da qui in poi l'app si apre anche senza rete.

### 7. (Consigliato) Chiudi le registrazioni
Quando l'account è stato creato: **Authentication → Impostazioni → Azioni utente** → togli la spunta a **Abilita creazione (registrazione)**.
Così nessun altro può creare account. Eventuali nuovi utenti li aggiungi dalla scheda **Utenti → Aggiungi utente**.

## Come funziona offline
- I libri sono salvati anche sul dispositivo: ricerca, consultazione e modifiche funzionano senza rete.
- Le modifiche fatte offline vengono inviate al cloud appena torna la connessione. L'etichetta in alto indica cosa è in attesa.
- Il **primo accesso** su ogni dispositivo richiede internet.
- Su iPhone, se l'app non viene aperta per settimane, iOS può cancellare la copia locale. I dati restano nel cloud e vengono riscaricati alla prima apertura online.
- Se lo stesso libro viene modificato offline su due dispositivi, resta l'ultima modifica sincronizzata.

## Backup ed esportazione
- Menu **⋯ → Esporta in Excel**: crea un file `.xlsx` con tutti i libri, ordinati per autore. Colonne: titolo, autore, ce l'ho, da comprare, stato, valutazione, posizione, note.
- Menu **⋯ → Esporta backup (JSON)**: copia completa dei dati.

Su iPhone si apre la condivisione, da cui puoi salvare il file in File/iCloud o aprirlo in Excel o Numbers.

## Sviluppo
- Sito statico, senza build: basta servire la cartella (es. `python3 -m http.server`).
- Test della logica (ricerca, filtri, validazione): `npm test` (Node 20+).
- I limiti dei campi in `js/books.js` (`sanitizeBook`) devono restare allineati a `firestore.rules`.
- Struttura: `js/app.js` (interfaccia), `js/firebase.js` (login e database), `js/search.js` (ricerca e doppioni), `js/books.js` (modello, filtri, ordinamenti), `js/xlsx.js` (file Excel), `sw.js` (offline).
