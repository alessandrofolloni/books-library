import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, SORTS, filterByTab, sanitizeBook, sortByTitle, groupBooks, exportRows } from '../js/books.js';

test('sanitizeBook trims fields and applies defaults', () => {
  assert.deepEqual(sanitizeBook({ title: '  Dune  ', author: ' Herbert ' }), {
    title: 'Dune', author: 'Herbert', owned: false, wishlist: false,
    status: 'none', location: '', rating: null, notes: '',
  });
});

test('sanitizeBook rejects empty titles', () => {
  assert.equal(sanitizeBook({ title: '   ' }), null);
  assert.equal(sanitizeBook({}), null);
});

test('sanitizeBook clears wishlist when owned', () => {
  const book = sanitizeBook({ title: 'X', owned: true, wishlist: true });
  assert.equal(book.owned, true);
  assert.equal(book.wishlist, false);
});

test('sanitizeBook keeps only integer ratings from 1 to 5', () => {
  assert.equal(sanitizeBook({ title: 'X', rating: '4' }).rating, 4);
  assert.equal(sanitizeBook({ title: 'X', rating: '0' }).rating, null);
  assert.equal(sanitizeBook({ title: 'X', rating: 7 }).rating, null);
  assert.equal(sanitizeBook({ title: 'X', rating: '' }).rating, null);
  assert.equal(sanitizeBook({ title: 'X', rating: 3.5 }).rating, null);
});

test('sanitizeBook falls back to none for unknown status and truncates long text', () => {
  const book = sanitizeBook({ title: 'x'.repeat(400), status: 'boh', notes: 'n'.repeat(3000) });
  assert.equal(book.status, 'none');
  assert.equal(book.title.length, 300);
  assert.equal(book.notes.length, 2000);
});

test('filterByTab selects the right books', () => {
  const books = [
    { id: 'a', owned: true, wishlist: false, status: 'read' },
    { id: 'b', owned: false, wishlist: true, status: 'none' },
    { id: 'c', owned: true, wishlist: false, status: 'reading' },
    { id: 'd', owned: false, wishlist: false, status: 'read' },
  ];
  const ids = (tab) => filterByTab(books, tab).map((b) => b.id);
  assert.deepEqual(ids('all'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids('owned'), ['a', 'c']);
  assert.deepEqual(ids('reading'), ['c']);
  assert.deepEqual(ids('read'), ['a', 'd']);
  assert.deepEqual(ids('wishlist'), ['b']);
  assert.deepEqual(TABS.map((t) => t.id), ['all', 'owned', 'reading', 'read', 'wishlist']);
});

test('sortByTitle ignores articles and case', () => {
  const sorted = sortByTitle([{ title: 'zeta' }, { title: 'Il Barone' }, { title: 'alfa' }]);
  assert.deepEqual(sorted.map((b) => b.title), ['alfa', 'Il Barone', 'zeta']);
});

test('groupBooks by title uses first letters, ignoring articles', () => {
  const groups = groupBooks([{ title: 'Zeta' }, { title: "L'amica" }, { title: 'Il barone' }, { title: '1984' }], 'title');
  assert.deepEqual(groups.map((g) => g.label), ['#', 'A', 'B', 'Z']);
  assert.deepEqual(groups[1].books.map((b) => b.title), ["L'amica"]);
});

test('groupBooks by author groups spellings and sorts by surname', () => {
  const books = [
    { title: 'Siddharta', author: 'Hermann Hesse' },
    { title: 'Storia della bambina perduta', author: 'Elena Ferrante' },
    { title: 'Senza', author: '' },
    { title: "L'amica geniale", author: 'elena  ferrante' },
    { title: 'Il nome della rosa', author: 'Umberto Eco' },
  ];
  const groups = groupBooks(books, 'author');
  assert.deepEqual(groups.map((g) => g.label), ['Umberto Eco', 'Elena Ferrante', 'Hermann Hesse', 'Senza autore']);
  assert.deepEqual(groups[1].books.map((b) => b.title), ["L'amica geniale", 'Storia della bambina perduta']);
});

test('groupBooks by recent puts newest first in a single group', () => {
  const at = (ms) => ({ toMillis: () => ms });
  const groups = groupBooks([
    { title: 'Vecchio', createdAt: at(1) },
    { title: 'Nuovo', createdAt: at(3) },
    { title: 'Senza data' },
  ], 'recent');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, null);
  assert.deepEqual(groups[0].books.map((b) => b.title), ['Nuovo', 'Vecchio', 'Senza data']);
});

test('groupBooks by rating goes from 5 stars down, unrated last', () => {
  const groups = groupBooks([
    { title: 'B', rating: 3 }, { title: 'A', rating: 5 }, { title: 'C', rating: null }, { title: 'D', rating: 5 },
  ], 'rating');
  assert.deepEqual(groups.map((g) => g.label), ['★★★★★', '★★★☆☆', 'Senza voto']);
  assert.deepEqual(groups[0].books.map((b) => b.title), ['A', 'D']);
});

test('groupBooks falls back to title for unknown sort and SORTS lists all modes', () => {
  assert.deepEqual(groupBooks([{ title: 'Alfa' }], 'boh').map((g) => g.label), ['A']);
  assert.deepEqual(SORTS.map((s) => s.id), ['title', 'author', 'recent', 'rating']);
});

test('exportRows lists every book by author with readable columns', () => {
  const rows = exportRows([
    { title: 'Siddharta', author: 'Hermann Hesse', owned: true, wishlist: false, status: 'read', rating: 4, location: 'Salotto', notes: '' },
    { title: 'Dune', author: '', owned: false, wishlist: true, status: 'none', rating: null, location: '', notes: 'regalo' },
    { title: 'Il nome della rosa', author: 'Umberto Eco', owned: true, wishlist: false, status: 'reading', rating: null, location: '', notes: '' },
  ]);
  assert.deepEqual(rows, [
    ['Titolo', 'Autore', "Ce l'ho", 'Da comprare', 'Stato', 'Valutazione', 'Posizione', 'Note'],
    ['Il nome della rosa', 'Umberto Eco', 'Sì', '', 'Sto leggendo', null, '', ''],
    ['Siddharta', 'Hermann Hesse', 'Sì', '', 'Letto', 4, 'Salotto', ''],
    ['Dune', '', 'No', 'Sì', '', null, '', 'regalo'],
  ]);
});
