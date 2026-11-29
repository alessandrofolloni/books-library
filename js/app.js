// UI: schermate, ricerca, liste e form. Tutto il testo dell'utente è inserito con textContent.

import {
  isConfigured, onUser, signIn, signUp, resetPassword, signOutUser, authErrorMessage,
  watchBooks, saveBook, deleteBook, onWriteError,
} from './firebase.js';
import { searchBooks, findDuplicates } from './search.js';
import { TABS, STATUSES, filterByTab, sanitizeBook, sortByTitle } from './books.js';

const $ = (selector) => document.querySelector(selector);

const state = {
  user: null,
  books: [],
  pending: 0,
  tab: 'all',
  query: '',
  editingId: null,
  unsubscribe: null,
  authMode: 'login',
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c != null && c !== false && c !== ''));
  return node;
}

function show(screen) {
  for (const id of ['setup', 'auth', 'main']) $(`#${id}`).hidden = id !== screen;
}

let toastTimer;
function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('visible'), 2600);
}

// --- Autenticazione ---

function setAuthMode(mode) {
  state.authMode = mode;
  const signup = mode === 'signup';
  $('#auth-title').textContent = signup ? 'Crea il tuo account' : 'Accedi alla tua libreria';
  $('#auth-submit').textContent = signup ? 'Registrati' : 'Accedi';
  $('#auth-toggle').textContent = signup ? 'Hai già un account? Accedi' : 'Non hai un account? Registrati';
  $('#auth-form').elements.password.autocomplete = signup ? 'new-password' : 'current-password';
  $('#auth-message').textContent = '';
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  const message = $('#auth-message');
  if (!email || !password) {
    message.textContent = 'Inserisci email e password.';
    return;
  }
  const button = $('#auth-submit');
  button.disabled = true;
  message.textContent = '';
  try {
    await (state.authMode === 'signup' ? signUp(email, password) : signIn(email, password));
    form.reset();
  } catch (err) {
    message.textContent = authErrorMessage(err);
  } finally {
    button.disabled = false;
  }
}

async function handleReset() {
  const email = $('#auth-form').elements.email.value.trim();
  const message = $('#auth-message');
  if (!email) {
    message.textContent = 'Scrivi la tua email qui sopra, poi premi di nuovo.';
    return;
  }
  try {
    await resetPassword(email);
    message.textContent = "Se l'account esiste ti abbiamo inviato un'email (controlla anche lo spam).";
  } catch (err) {
    message.textContent = authErrorMessage(err);
  }
}

function handleUser(user) {
  state.unsubscribe?.();
  state.unsubscribe = null;
  state.user = user;
  state.books = [];
  if (!user) {
    show('auth');
    return;
  }
  $('#user-email').textContent = user.email;
  show('main');
  render();
  state.unsubscribe = watchBooks(user.uid, ({ books, pending }) => {
    state.books = sortByTitle(books);
    state.pending = pending;
    render();
  }, () => toast('Impossibile caricare i libri. Riprova più tardi.'));
}

// --- Liste e ricerca ---

function render() {
  renderTabs();
  renderList();
  renderStatus();
}

function renderTabs() {
  const nav = $('#tabs');
  nav.hidden = Boolean(state.query.trim());
  nav.replaceChildren(...TABS.map((tab) => el('button', {
    class: `tab${tab.id === state.tab ? ' active' : ''}`,
    type: 'button',
    onclick: () => { state.tab = tab.id; render(); },
  }, tab.label, el('span', { class: 'count' }, String(filterByTab(state.books, tab.id).length)))));
}

const EMPTY_MESSAGES = {
  all: 'Nessun libro ancora. Tocca + per aggiungere il primo.',
  owned: 'Nessun libro segnato come posseduto.',
  reading: 'Non stai leggendo nessun libro.',
  read: 'Nessun libro letto, per ora.',
  wishlist: 'La lista da comprare è vuota.',
};

function renderList() {
  const query = state.query.trim();
  const books = query ? searchBooks(state.books, query) : filterByTab(state.books, state.tab);
  $('#list').replaceChildren(...books.map(bookCard));
  renderBanner(query, books);
  const empty = $('#empty');
  empty.hidden = Boolean(query) || books.length > 0;
  empty.textContent = EMPTY_MESSAGES[state.tab];
}

function renderBanner(query, results) {
  const banner = $('#banner');
  if (!query) {
    banner.replaceChildren();
    return;
  }
  const addButtons = el('div', { class: 'banner-actions' },
    el('button', { class: 'btn primary', type: 'button', onclick: () => openForm({ title: query, owned: true }) }, 'Aggiungi'),
    el('button', { class: 'btn', type: 'button', onclick: () => openForm({ title: query, wishlist: true }) }, 'Da comprare'));
  if (!results.length) {
    banner.replaceChildren(el('div', { class: 'banner not-found' },
      el('strong', {}, "Non ce l'hai"),
      el('p', {}, `Nessun libro trovato per “${query}”.`),
      addButtons));
    return;
  }
  const owned = results.some((b) => b.owned);
  banner.replaceChildren(el('div', { class: `banner ${owned ? 'found' : 'partial'}` },
    el('strong', {}, owned ? "Ce l'hai già" : "Trovato, ma non ce l'hai"),
    el('p', {}, results.length === 1 ? '1 risultato' : `${results.length} risultati`)));
}

function ownershipBadge(book) {
  if (book.owned) return el('span', { class: 'badge owned' }, "Ce l'ho");
  if (book.wishlist) return el('span', { class: 'badge wishlist' }, 'Da comprare');
  return el('span', { class: 'badge muted' }, "Non ce l'ho");
}

function bookCard(book) {
  const rating = book.rating;
  return el('li', {}, el('button', { class: 'card', type: 'button', onclick: () => openForm(book) },
    el('span', { class: 'card-title' }, book.title),
    book.author && el('span', { class: 'card-author' }, book.author),
    el('span', { class: 'badges' },
      ownershipBadge(book),
      book.status !== 'none' && el('span', { class: `badge status-${book.status}` }, STATUSES[book.status]),
      book.location && el('span', { class: 'badge muted' }, `📍 ${book.location}`),
      rating && el('span', { class: 'stars', 'aria-label': `${rating} su 5` }, '★'.repeat(rating) + '☆'.repeat(5 - rating)))));
}

function renderStatus() {
  const chip = $('#sync-status');
  if (!navigator.onLine) chip.textContent = state.pending ? `Offline · ${state.pending} da sincronizzare` : 'Offline';
  else chip.textContent = state.pending ? 'Sincronizzazione…' : '';
  chip.hidden = !chip.textContent;
}

// --- Form libro ---

const form = $('#book-form');
const fields = form.elements;

function openForm(book = {}) {
  form.reset();
  state.editingId = book.id ?? null;
  fields.title.value = book.title ?? '';
  fields.author.value = book.author ?? '';
  fields.owned.checked = Boolean(book.owned);
  fields.wishlist.checked = Boolean(book.wishlist);
  fields.status.value = book.status ?? 'none';
  fields.rating.value = book.rating ? String(book.rating) : '';
  fields.location.value = book.location ?? '';
  fields.notes.value = book.notes ?? '';
  $('#book-dialog-title').textContent = state.editingId ? 'Modifica libro' : 'Nuovo libro';
  $('#book-delete').hidden = !state.editingId;
  $('#book-message').textContent = '';
  updateWishlistField();
  updateDuplicateWarning();
  $('#book-dialog').showModal();
}

function updateWishlistField() {
  $('#wishlist-field').hidden = fields.owned.checked;
}

function updateDuplicateWarning() {
  const warning = $('#duplicate-warning');
  const dupes = findDuplicates(state.books, { title: fields.title.value, author: fields.author.value }, state.editingId);
  warning.hidden = !dupes.length;
  if (!dupes.length) return;
  const first = dupes[0];
  const where = first.owned ? "ce l'hai già" : first.wishlist ? 'è già nella lista da comprare' : 'è già nella libreria';
  warning.textContent = `Attenzione: “${first.title}”${first.author ? ` di ${first.author}` : ''} ${where}.`;
}

function handleBookSubmit(event) {
  event.preventDefault();
  const book = sanitizeBook({
    title: fields.title.value,
    author: fields.author.value,
    owned: fields.owned.checked,
    wishlist: fields.wishlist.checked,
    status: fields.status.value,
    rating: fields.rating.value,
    location: fields.location.value,
    notes: fields.notes.value,
  });
  if (!book) {
    $('#book-message').textContent = 'Il titolo è obbligatorio.';
    fields.title.focus();
    return;
  }
  saveBook(state.user.uid, state.editingId, book);
  $('#book-dialog').close();
  toast(navigator.onLine ? 'Salvato' : 'Salvato sul dispositivo, verrà sincronizzato');
}

function handleDelete() {
  const book = state.books.find((b) => b.id === state.editingId);
  if (!book || !confirm(`Eliminare “${book.title}”?`)) return;
  deleteBook(state.user.uid, book.id);
  $('#book-dialog').close();
  toast('Eliminato');
}

// --- Backup ---

const toIso = (value) => (value?.toDate ? value.toDate().toISOString() : null);

async function exportBooks() {
  const books = state.books.map(({ createdAt, updatedAt, ...book }) => ({
    ...book, createdAt: toIso(createdAt), updatedAt: toIso(updatedAt),
  }));
  const json = JSON.stringify({ exportedAt: new Date().toISOString(), books }, null, 2);
  const name = `libreria-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: 'application/json' });
  // Su iPhone la condivisione permette di salvare il file in File/iCloud.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
    } catch (err) {
      if (err.name !== 'AbortError') toast('Esportazione non riuscita.');
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const link = el('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Avvio ---

function bindEvents() {
  $('#auth-form').addEventListener('submit', handleAuthSubmit);
  $('#auth-toggle').addEventListener('click', () => setAuthMode(state.authMode === 'login' ? 'signup' : 'login'));
  $('#auth-reset').addEventListener('click', handleReset);

  $('#search').addEventListener('input', (e) => { state.query = e.target.value; render(); });
  $('#add').addEventListener('click', () => openForm({ title: state.query.trim(), owned: true }));

  form.addEventListener('submit', handleBookSubmit);
  fields.title.addEventListener('input', updateDuplicateWarning);
  fields.author.addEventListener('input', updateDuplicateWarning);
  fields.owned.addEventListener('change', updateWishlistField);
  $('#book-cancel').addEventListener('click', () => $('#book-dialog').close());
  $('#book-delete').addEventListener('click', handleDelete);

  $('#menu-open').addEventListener('click', () => $('#menu-dialog').showModal());
  $('#menu-close').addEventListener('click', () => $('#menu-dialog').close());
  $('#export').addEventListener('click', exportBooks);
  $('#logout').addEventListener('click', () => { $('#menu-dialog').close(); signOutUser(); });

  window.addEventListener('online', renderStatus);
  window.addEventListener('offline', renderStatus);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

bindEvents();
if (isConfigured()) {
  onWriteError(() => toast('Una modifica non è stata salvata sul server. Riprova.'));
  onUser(handleUser);
} else {
  show('setup');
}
