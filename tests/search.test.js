import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, tokenize, editDistance, searchBooks, findDuplicates } from '../js/search.js';

const books = [
  { id: '1', title: "L'amica geniale", author: 'Elena Ferrante' },
  { id: '2', title: 'I promessi sposi', author: 'Alessandro Manzoni' },
  { id: '3', title: 'Il nome della rosa', author: 'Umberto Eco' },
  { id: '4', title: 'Nome', author: '' },
  { id: '5', title: 'Nomenclatura', author: '' },
];
const titles = (list) => list.map((b) => b.title);

test('normalize strips case, accents, punctuation and apostrophes', () => {
  assert.equal(normalize("L'Amica Geniale!"), 'l amica geniale');
  assert.equal(normalize('  Perché   così?  '), 'perche cosi');
  assert.equal(normalize(undefined), '');
});

test('tokenize drops articles', () => {
  assert.deepEqual(tokenize('Il nome della rosa'), ['nome', 'della', 'rosa']);
  assert.deepEqual(tokenize("L'amica geniale"), ['amica', 'geniale']);
});

test('editDistance counts substitutions, insertions and transpositions', () => {
  assert.equal(editDistance('promesi', 'promessi'), 1);
  assert.equal(editDistance('ab', 'ba'), 1);
  assert.equal(editDistance('rosa', 'rosa'), 0);
  assert.equal(editDistance('', 'abc'), 3);
});

test('searchBooks finds by partial words, accents and typos', () => {
  assert.deepEqual(titles(searchBooks(books, 'amica genial')), ["L'amica geniale"]);
  assert.deepEqual(titles(searchBooks(books, "L'AMICA")), ["L'amica geniale"]);
  assert.deepEqual(titles(searchBooks(books, 'promesi sposi')), ['I promessi sposi']);
  assert.deepEqual(titles(searchBooks(books, 'umbreto')), ['Il nome della rosa']);
  assert.deepEqual(titles(searchBooks(books, 'manzoni sposi')), ['I promessi sposi']);
});

test('searchBooks returns nothing for no match or empty query', () => {
  assert.deepEqual(searchBooks(books, 'zzz'), []);
  assert.deepEqual(searchBooks(books, '   '), []);
});

test('searchBooks ranks exact matches before prefixes', () => {
  const result = titles(searchBooks(books, 'nome'));
  assert.equal(result[0], 'Nome');
  assert.ok(result.indexOf('Il nome della rosa') < result.indexOf('Nomenclatura'));
});

test('findDuplicates detects same title ignoring articles and case', () => {
  const dupes = findDuplicates(books, { title: 'nome della rosa', author: 'Umberto Eco' });
  assert.deepEqual(titles(dupes), ['Il nome della rosa']);
});

test('findDuplicates tolerates small typos in long titles', () => {
  const dupes = findDuplicates(books, { title: 'I promesi sposi', author: '' });
  assert.deepEqual(titles(dupes), ['I promessi sposi']);
});

test('findDuplicates excludes the edited book and different authors', () => {
  assert.deepEqual(findDuplicates(books, { title: 'Il nome della rosa', author: 'Umberto Eco' }, '3'), []);
  assert.deepEqual(findDuplicates(books, { title: 'Il nome della rosa', author: 'Altro Autore' }), []);
});
