// UI: schermate, ricerca, liste e form. Tutto il testo dell'utente è inserito con textContent.

import {
  isConfigured, onUser, signIn, signUp, resetPassword, signOutUser, authErrorMessage,
  watchBooks, saveBook, deleteBook, onWriteError,
} from './firebase.js';
import { searchBooks, findDuplicates, tokenize } from './search.js';
import {
  TABS, SORTS, STATUSES, EXPORT_COLUMNS, filterByTab, sanitizeBook, sortByTitle, groupBooks, exportRows,
} from './books.js';
import { buildXlsx } from './xlsx.js';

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
  sort: readSetting('sort', 'title'),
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

// Icone SVG statiche (nessun dato utente): sicuro usare innerHTML.
const ICONS = {
  all: '<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  owned: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="m16 5 3.6-1 3 15.5-3.7 1z"/>',
  reading: '<path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/>',
  read: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  wishlist: '<path d="M3 4h2l2.5 11h11L21 7H6.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
};

function icon(name, size = 24) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}

function selectTab(tabId) {
  state.tab = tabId;
  state.query = '';
  $('#search').value = '';
  render();
  window.scrollTo(0, 0);
}

function renderTabs() {
  const searching = Boolean(state.query.trim());
  $('#tabs').replaceChildren(...TABS.map((tab) => el('button', {
    class: `tab${tab.id === state.tab && !searching ? ' active' : ''}`,
    type: 'button',
    onclick: () => selectTab(tab.id),
  }, icon(tab.id), el('span', {}, tab.label))));
}

const EMPTY_MESSAGES = {
  all: 'Nessun libro ancora. Tocca + per aggiungere il primo.',
  owned: 'Nessun libro segnato come posseduto.',
  reading: 'Non stai leggendo nessun libro.',
  read: 'Nessun libro letto, per ora.',
  wishlist: 'La lista da comprare è vuota.',
};

const countLabel = (n) => (n === 1 ? '1 libro' : `${n} libri`);

function renderList() {
  const query = state.query.trim();
  const books = query ? searchBooks(state.books, query) : filterByTab(state.books, state.tab);
  const tab = TABS.find((t) => t.id === state.tab);
  $('#view-title').textContent = query ? 'Ricerca' : state.tab === 'all' ? 'La mia libreria' : tab.label;
  $('#view-count').textContent = query ? '' : countLabel(books.length);
  $('#sort-control').hidden = Boolean(query);
  $('#list').replaceChildren(...(query ? books.map(bookRow) : groupedRows(books)));
  renderBanner(query, books);
  const empty = $('#empty');
  empty.hidden = Boolean(query) || books.length > 0;
  empty.textContent = EMPTY_MESSAGES[state.tab];
}

function groupedRows(books) {
  return groupBooks(books, state.sort).flatMap(({ label, books: group }) => [
    label && el('li', { class: 'letter' }, label),
    ...group.map(bookRow),
  ]).filter(Boolean);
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

const COVER_COLORS = 8;

function coverColor(title) {
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return hash % COVER_COLORS;
}

function initials(title) {
  const words = tokenize(title);
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  const text = words.length ? words[0][0] + last : title.trim()[0] ?? '?';
  return text.toUpperCase();
}

function bookMeta(book) {
  const items = [];
  if (!book.owned) {
    items.push(book.wishlist
      ? el('span', { class: 'tag buy' }, '+ Da comprare')
      : el('span', { class: 'tag muted' }, "Non ce l'ho"));
  }
  if (book.status !== 'none') items.push(el('span', { class: `tag dot ${book.status}` }, STATUSES[book.status]));
  if (book.rating) {
    items.push(el('span', { class: 'stars', 'aria-label': `${book.rating} su 5` },
      '★'.repeat(book.rating) + '☆'.repeat(5 - book.rating)));
  }
  if (book.location) items.push(el('span', { class: 'location' }, icon('pin', 13), book.location));
  return items;
}

function bookRow(book) {
  const cover = book.owned ? `cover c${coverColor(book.title)}` : 'cover ghost';
  return el('li', {}, el('button', { class: 'row', type: 'button', onclick: () => openForm(book) },
    el('span', { class: cover, 'aria-hidden': 'true' }, initials(book.title)),
    el('span', { class: 'row-info' },
      el('span', { class: 'row-title' }, book.title),
      book.author && el('span', { class: 'row-author' }, book.author),
      el('span', { class: 'meta' }, ...bookMeta(book)))));
}

// --- Tema ---

// Preferenze per dispositivo. Se lo storage non è disponibile (es. navigazione privata)
// valgono solo per questa sessione.
function readSetting(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeSetting(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Ignorato: vedi readSetting.
  }
}

const savedTheme = () => readSetting('theme', 'auto');

function updateThemeColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  $('meta[name="theme-color"]').setAttribute('content', bg);
}

function applyTheme(theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  writeSetting('theme', theme === 'auto' ? null : theme);
  updateThemeColor();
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
  fillAuthorSuggestions();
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

// Suggerisce gli autori già presenti, così lo stesso autore viene scritto sempre uguale.
function fillAuthorSuggestions() {
  const authors = new Map();
  for (const b of state.books) {
    const name = b.author?.trim();
    if (name && !authors.has(name.toLowerCase())) authors.set(name.toLowerCase(), name);
  }
  $('#authors').replaceChildren(...[...authors.values()]
    .sort((a, b) => a.localeCompare(b, 'it'))
    .map((name) => el('option', { value: name })));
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

const today = () => new Date().toISOString().slice(0, 10);

// Su iPhone si apre la condivisione, da cui salvare in File/iCloud o aprire in Excel/Numbers.
async function shareFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
    } catch (err) {
      if (err.name !== 'AbortError') toast('Esportazione non riuscita.');
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const link = el('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportBooks() {
  const books = state.books.map(({ createdAt, updatedAt, ...book }) => ({
    ...book, createdAt: toIso(createdAt), updatedAt: toIso(updatedAt),
  }));
  const json = JSON.stringify({ exportedAt: new Date().toISOString(), books }, null, 2);
  return shareFile(new File([json], `libreria-${today()}.json`, { type: 'application/json' }));
}

function exportExcel() {
  if (!state.books.length) {
    toast('Nessun libro da esportare.');
    return undefined;
  }
  const bytes = buildXlsx(exportRows(state.books), {
    sheetName: 'Libri',
    widths: EXPORT_COLUMNS.map((c) => c.width),
  });
  return shareFile(new File([bytes], `libreria-${today()}.xlsx`, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }));
}

// --- Segnalazione problemi ---

// Indirizzo diviso in due parti per non lasciarlo in chiaro ai raccoglitori automatici di email.
const REPORT_EMAIL = ['allefollo', 'gmail.com'].join('@');

function openReport() {
  $('#menu-dialog').close();
  $('#report-form').reset();
  $('#report-address').textContent = REPORT_EMAIL;
  $('#report-message').textContent = '';
  $('#report-dialog').showModal();
}

function handleReportSubmit(event) {
  event.preventDefault();
  const message = event.target.elements.message.value.trim();
  if (!message) {
    $('#report-message').textContent = 'Descrivi il problema prima di inviare.';
    return;
  }
  const details = [
    `Account: ${state.user?.email ?? '-'}`,
    `Data: ${new Date().toLocaleString('it-IT')}`,
    `Online: ${navigator.onLine ? 'sì' : 'no'}`,
    `Libri: ${state.books.length}`,
    `Dispositivo: ${navigator.userAgent}`,
  ].join('\n');
  const subject = encodeURIComponent('Libreria – segnalazione problema');
  const body = encodeURIComponent(`${message}\n\n---\n${details}`);
  window.location.href = `mailto:${REPORT_EMAIL}?subject=${subject}&body=${body}`;
  $('#report-dialog').close();
}

// --- Avvio ---

function bindEvents() {
  $('#auth-form').addEventListener('submit', handleAuthSubmit);
  $('#auth-toggle').addEventListener('click', () => setAuthMode(state.authMode === 'login' ? 'signup' : 'login'));
  $('#auth-reset').addEventListener('click', handleReset);

  $('#search').addEventListener('input', (e) => { state.query = e.target.value; render(); });
  const sortSelect = $('#sort');
  sortSelect.replaceChildren(...SORTS.map((sort) => el('option', { value: sort.id }, sort.label)));
  if (!SORTS.some((sort) => sort.id === state.sort)) state.sort = 'title';
  sortSelect.value = state.sort;
  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value;
    writeSetting('sort', state.sort);
    render();
  });
  $('#add').addEventListener('click', () => openForm({ title: state.query.trim(), owned: true }));

  form.addEventListener('submit', handleBookSubmit);
  fields.title.addEventListener('input', updateDuplicateWarning);
  fields.author.addEventListener('input', updateDuplicateWarning);
  fields.owned.addEventListener('change', updateWishlistField);
  $('#book-cancel').addEventListener('click', () => $('#book-dialog').close());
  $('#book-delete').addEventListener('click', handleDelete);

  $('#menu-open').addEventListener('click', () => {
    $(`#theme-options input[value="${savedTheme()}"]`).checked = true;
    $('#menu-dialog').showModal();
  });
  $('#theme-options').addEventListener('change', (e) => applyTheme(e.target.value));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateThemeColor);
  $('#menu-close').addEventListener('click', () => $('#menu-dialog').close());
  $('#export').addEventListener('click', exportBooks);
  $('#export-excel').addEventListener('click', exportExcel);
  $('#report-open').addEventListener('click', openReport);
  $('#report-form').addEventListener('submit', handleReportSubmit);
  $('#report-form').addEventListener('input', () => { $('#report-message').textContent = ''; });
  $('#report-cancel').addEventListener('click', () => $('#report-dialog').close());
  $('#logout').addEventListener('click', () => { $('#menu-dialog').close(); signOutUser(); });

  window.addEventListener('online', renderStatus);
  window.addEventListener('offline', renderStatus);
}

if ('serviceWorker' in navigator) {
  // Quando arriva un service worker nuovo, ricarica una volta per usare subito la nuova versione.
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) location.reload();
  });
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

bindEvents();
updateThemeColor();
if (isConfigured()) {
  onWriteError(() => toast('Una modifica non è stata salvata sul server. Riprova.'));
  onUser(handleUser);
} else {
  show('setup');
}
