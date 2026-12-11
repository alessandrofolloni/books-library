// Modello dati del libro: viste, filtri e pulizia dei campi.
// I limiti devono restare allineati a firestore.rules.

import { normalize, tokenize } from './search.js';

export const STATUSES = {
  none: 'Nessuno',
  to_read: 'Da leggere',
  reading: 'Sto leggendo',
  read: 'Letto',
};

export const TABS = [
  { id: 'all', label: 'Tutti' },
  { id: 'owned', label: "Ce l'ho" },
  { id: 'reading', label: 'In lettura' },
  { id: 'read', label: 'Letti' },
  { id: 'wishlist', label: 'Da comprare' },
];

const FILTERS = {
  all: () => true,
  owned: (b) => b.owned,
  reading: (b) => b.status === 'reading',
  read: (b) => b.status === 'read',
  wishlist: (b) => !b.owned && b.wishlist,
};

export function filterByTab(books, tabId) {
  return books.filter(FILTERS[tabId] ?? FILTERS.all);
}

const text = (value, max) => String(value ?? '').trim().slice(0, max);

export function sanitizeBook(input) {
  const title = text(input.title, 300);
  if (!title) return null;
  const owned = Boolean(input.owned);
  const rating = Number(input.rating);
  return {
    title,
    author: text(input.author, 200),
    owned,
    wishlist: !owned && Boolean(input.wishlist),
    status: Object.hasOwn(STATUSES, input.status) ? input.status : 'none',
    location: text(input.location, 200),
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
    notes: text(input.notes, 2000),
  };
}

export function sortByTitle(books) {
  const key = (b) => tokenize(b.title).join(' ');
  return [...books].sort((a, b) => key(a).localeCompare(key(b), 'it'));
}

export const SORTS = [
  { id: 'title', label: 'Titolo A–Z' },
  { id: 'author', label: 'Autore' },
  { id: 'recent', label: 'Aggiunti di recente' },
  { id: 'rating', label: 'Valutazione' },
];

// Raggruppa in sezioni consecutive con la stessa etichetta, mantenendo l'ordine di `sorted`.
function sections(sorted, labelOf) {
  const groups = [];
  for (const book of sorted) {
    const label = labelOf(book);
    if (groups.at(-1)?.label !== label) groups.push({ label, books: [] });
    groups.at(-1).books.push(book);
  }
  return groups;
}

function titleLetter(book) {
  const letter = tokenize(book.title)[0]?.[0]?.toUpperCase() ?? '';
  return /\p{L}/u.test(letter) ? letter : '#';
}

const capitals = (s) => (s.match(/\p{Lu}/gu) ?? []).length;

// Nome da mostrare per un autore scritto in più modi: il più frequente, a parità il più "maiuscolo".
function displayAuthor(books) {
  const counts = new Map();
  for (const b of books) {
    const name = b.author.trim().replace(/\s+/g, ' ');
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort(([a, x], [b, y]) => y - x || capitals(b) - capitals(a) || a.localeCompare(b, 'it'))[0][0];
}

// Ordina per cognome, assunto come ultima parola del nome.
function surnameKey(authorKey) {
  return `${authorKey.split(' ').at(-1)} ${authorKey}`;
}

function groupByAuthor(books) {
  const byAuthor = new Map();
  for (const book of sortByTitle(books)) {
    const key = normalize(book.author);
    if (!byAuthor.has(key)) byAuthor.set(key, []);
    byAuthor.get(key).push(book);
  }
  const unknown = byAuthor.get('');
  byAuthor.delete('');
  const groups = [...byAuthor]
    .sort(([a], [b]) => surnameKey(a).localeCompare(surnameKey(b), 'it'))
    .map(([, list]) => ({ label: displayAuthor(list), books: list }));
  if (unknown) groups.push({ label: 'Senza autore', books: unknown });
  return groups;
}

const createdMillis = (book) => book.createdAt?.toMillis?.() ?? 0;
const starsLabel = (rating) => (rating ? '★'.repeat(rating) + '☆'.repeat(5 - rating) : 'Senza voto');

export function groupBooks(books, sortId) {
  switch (sortId) {
    case 'author':
      return groupByAuthor(books);
    case 'recent':
      return books.length
        ? [{ label: null, books: [...books].sort((a, b) => createdMillis(b) - createdMillis(a)) }]
        : [];
    case 'rating':
      return sections(
        sortByTitle(books).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)),
        (b) => starsLabel(b.rating),
      );
    default:
      return sections(sortByTitle(books), titleLetter);
  }
}

export const EXPORT_COLUMNS = [
  { header: 'Titolo', width: 40 },
  { header: 'Autore', width: 28 },
  { header: "Ce l'ho", width: 9 },
  { header: 'Da comprare', width: 13 },
  { header: 'Stato', width: 14 },
  { header: 'Valutazione', width: 12 },
  { header: 'Posizione', width: 24 },
  { header: 'Note', width: 40 },
];

// Righe per l'esportazione Excel: intestazione, poi tutti i libri ordinati per autore e titolo.
export function exportRows(books) {
  const rows = groupBooks(books, 'author').flatMap((group) => group.books).map((b) => [
    b.title,
    b.author ?? '',
    b.owned ? 'Sì' : 'No',
    !b.owned && b.wishlist ? 'Sì' : '',
    b.status && b.status !== 'none' ? STATUSES[b.status] : '',
    b.rating ?? null,
    b.location ?? '',
    b.notes ?? '',
  ]);
  return [EXPORT_COLUMNS.map((c) => c.header), ...rows];
}
