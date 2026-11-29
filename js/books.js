// Modello dati del libro: viste, filtri e pulizia dei campi.
// I limiti devono restare allineati a firestore.rules.

import { tokenize } from './search.js';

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
