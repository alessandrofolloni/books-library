// Ricerca tollerante e rilevamento doppioni. Funzioni pure, senza dipendenze.

const ARTICLES = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'uno', 'una', 'the', 'a', 'an']);

export function normalize(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function tokenize(s) {
  return normalize(s).split(' ').filter((t) => t && !ARTICLES.has(t));
}

// Distanza di Levenshtein con trasposizioni adiacenti (optimal string alignment).
export function editDistance(a, b) {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d = Array.from({ length: rows }, (_, i) => [i, ...Array(cols - 1).fill(0)]);
  for (let j = 0; j < cols; j++) d[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

function maxTypos(length) {
  if (length >= 8) return 2;
  if (length >= 4) return 1;
  return 0;
}

// 3 = esatto, 2 = prefisso, 1 = con refuso, 0 = nessun match.
function tokenScore(query, token) {
  if (query === token) return 3;
  if (token.startsWith(query)) return 2;
  const typos = maxTypos(query.length);
  return typos && editDistance(query, token) <= typos ? 1 : 0;
}

export function searchBooks(books, query) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length) return [];
  const results = [];
  for (const book of books) {
    const bookTokens = tokenize(`${book.title} ${book.author ?? ''}`);
    let score = 0;
    for (const q of queryTokens) {
      const best = Math.max(0, ...bookTokens.map((t) => tokenScore(q, t)));
      if (!best) { score = 0; break; }
      score += best;
    }
    if (score) results.push({ book, score, length: bookTokens.length });
  }
  return results
    .sort((x, y) => y.score - x.score || x.length - y.length || x.book.title.localeCompare(y.book.title, 'it'))
    .map((r) => r.book);
}

function titleKey(title) {
  return tokenize(title).join(' ');
}

export function findDuplicates(books, candidate, excludeId) {
  const key = titleKey(candidate.title);
  const author = titleKey(candidate.author);
  if (!key) return [];
  return books.filter((book) => {
    if (book.id === excludeId) return false;
    const other = titleKey(book.title);
    const sameTitle = other === key || (key.length >= 8 && editDistance(key, other) <= 2);
    const otherAuthor = titleKey(book.author);
    const compatibleAuthor = !author || !otherAuthor || author === otherAuthor;
    return sameTitle && compatibleAuthor;
  });
}
