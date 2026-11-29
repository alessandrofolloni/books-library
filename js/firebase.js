// Accesso a Firebase: autenticazione e libri dell'utente su Firestore (con cache offline).

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export const isConfigured = () => Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let auth;
let db;
let writeErrorHandler = () => {};

if (isConfigured()) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
}

// --- Autenticazione ---

const AUTH_ERRORS = {
  'auth/invalid-email': 'Email non valida.',
  'auth/invalid-credential': 'Email o password errate.',
  'auth/user-not-found': 'Email o password errate.',
  'auth/wrong-password': 'Email o password errate.',
  'auth/missing-password': 'Inserisci la password.',
  'auth/weak-password': 'La password deve avere almeno 6 caratteri.',
  'auth/email-already-in-use': 'Esiste già un account con questa email.',
  'auth/too-many-requests': 'Troppi tentativi. Riprova tra qualche minuto.',
  'auth/network-request-failed': 'Connessione assente. Il primo accesso richiede internet.',
  'auth/operation-not-allowed': 'Registrazione disattivata.',
  'auth/admin-restricted-operation': 'Registrazione disattivata.',
};

export const authErrorMessage = (err) => AUTH_ERRORS[err?.code] ?? 'Qualcosa è andato storto. Riprova.';

export const onUser = (cb) => onAuthStateChanged(auth, cb);
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const signUp = (email, password) => createUserWithEmailAndPassword(auth, email, password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const signOutUser = () => signOut(auth);

// --- Libri ---

const booksRef = (uid) => collection(db, 'users', uid, 'books');

export function watchBooks(uid, cb, onError) {
  return onSnapshot(booksRef(uid), { includeMetadataChanges: true }, (snap) => {
    const books = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
    const pendingDocs = snap.docs.filter((d) => d.metadata.hasPendingWrites).length;
    cb({
      books,
      pending: Math.max(pendingDocs, snap.metadata.hasPendingWrites ? 1 : 0),
      fromCache: snap.metadata.fromCache,
    });
  }, onError);
}

export const onWriteError = (handler) => { writeErrorHandler = handler; };

// Le scritture non vanno attese: offline la promise si risolve solo alla sincronizzazione.
const report = (promise) => promise.catch((err) => writeErrorHandler(err));

export function saveBook(uid, id, fields) {
  if (id) {
    report(updateDoc(doc(booksRef(uid), id), { ...fields, updatedAt: serverTimestamp() }));
    return id;
  }
  const ref = doc(booksRef(uid));
  report(setDoc(ref, { ...fields, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  return ref.id;
}

export function deleteBook(uid, id) {
  report(deleteDoc(doc(booksRef(uid), id)));
}
