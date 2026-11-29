import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, filterByTab, sanitizeBook, sortByTitle } from '../js/books.js';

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
