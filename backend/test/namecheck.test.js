const { test } = require('node:test');
const assert = require('node:assert/strict');
const { namesMatch, isoDate } = require('../namecheck');

test('same person in any word order, with or without a middle name', () => {
  assert.equal(namesMatch('Kelvin Goswell', 'KELVIN', 'CHIDI', 'GOSWELL'), true);
  assert.equal(namesMatch('Kelvin Chidi Goswell', 'KELVIN', '', 'GOSWELL'), true);
  assert.equal(namesMatch('Goswell Kelvin', 'Kelvin', 'Chidi', 'Goswell'), true);
});

test('a different person is refused, even with the same surname', () => {
  assert.equal(namesMatch('Helen Goswell', 'KELVIN', '', 'GOSWELL'), false);
});

test('accents and apostrophes do not break the match', () => {
  assert.equal(namesMatch('Adé O\'Brien', 'ADE', '', "O'BRIEN"), true);
});

test('a single word name is never matched on its own', () => {
  assert.equal(namesMatch('Kelvin', 'KELVIN', '', 'GOSWELL'), false);
});

test('dates are read from the common formats', () => {
  assert.equal(isoDate('1997-05-16'), '1997-05-16');
  assert.equal(isoDate('1997-05-16T00:00:00.000Z'), '1997-05-16');
  assert.equal(isoDate('16/05/1997'), '1997-05-16');
  assert.equal(isoDate('not a date'), null);
  assert.equal(isoDate(null), null);
});

