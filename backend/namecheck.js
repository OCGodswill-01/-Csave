// Name and date rules for checking an ID against the official record. Pure functions: no network, no database.

const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Lower-case name words without punctuation or one-letter words ("A.", "O'" are ignored). */
function nameWords(s) {
  return [...new Set(plain(s).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w.length > 1))];
}

/**
 * True when the name on the member's CSave account and the name on the official record belong to the same person.
 * Word order does not matter ("Kelvin Goswell" = "Goswell Kelvin"). A middle name may be missing on one side:
 * the shorter name must be wholly inside the longer one and must have at least two words,
 * so "Helen Goswell" never matches "Kelvin Goswell".
 */
function namesMatch(accountName, recFirst, recMiddle, recLast) {
  const a = nameWords(accountName);
  const b = nameWords([recFirst, recMiddle, recLast].filter(Boolean).join(' '));
  if (a.length < 2 || b.length < 2) return false;
  const [small, big] = a.length <= b.length ? [a, b] : [b, a];
  const bigSet = new Set(big);
  return small.every(w => bigSet.has(w));
}

/** Returns yyyy-mm-dd from "1997-05-16", "1997-05-16T00:00:00.000Z" or "16/05/1997". Null when unreadable. */
function isoDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

module.exports = { nameWords, namesMatch, isoDate };
