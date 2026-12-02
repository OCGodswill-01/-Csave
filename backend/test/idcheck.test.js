const test = require('node:test');
const assert = require('node:assert/strict');
const { channelFor, buildRequest, readResponse, matchId, checkKycId } = require('../idcheck');

const ninReply = (over = {}) => ({ status: true, data: { nin_data: { firstname: 'CHIDERA', middlename: 'ANITA', surname: 'JOHNSON', birthdate: '22-05-1998' },
  face_data: { status: true, confidence: 99.9 }, ...over } });

test('only NIN and driver licence are checked automatically; the rest are by hand', () => {
  assert.equal(channelFor('NIN'), 'nin');
  assert.equal(channelFor("Driver's Licence"), 'driver');
  assert.equal(channelFor('Voter\'s Card'), null);
  assert.equal(channelFor('International Passport'), null);
});

test('the NIN request carries the number and the selfie, to the face-matching endpoint', () => {
  const r = buildRequest('nin', { idNo: '12345678901', accountName: 'Chidera Johnson', selfieB64: 'QUJD' });
  assert.equal(r.path, '/api/v1/verification/api/nin_w_face/');
  assert.deepEqual(r.body, { number: '12345678901', image: 'QUJD' });
  assert.equal(buildRequest('nin', { idNo: '1', accountName: 'A B', selfieB64: '' }), null);
});

test('the licence request splits the account name into a first and last name', () => {
  const r = buildRequest('driver', { idNo: 'ABC12345YZ00', accountName: 'Chidera Anita Johnson' });
  assert.equal(r.path, '/api/v1/verification/api/drivers_license_ng/');
  assert.deepEqual(r.body, { number: 'ABC12345YZ00', first_name: 'Chidera', last_name: 'Johnson' });
  assert.equal(buildRequest('driver', { idNo: 'X', accountName: 'Single' }), null);
});

test('the NIN reply is read from nin_data, with the face result', () => {
  const r = readResponse('nin', 200, ninReply());
  assert.equal(r.first, 'CHIDERA');
  assert.equal(r.last, 'JOHNSON');
  assert.equal(r.dob, '22-05-1998');
  assert.equal(r.faceMatched, true);
});

test('a reply without a usable record is unreadable, and a non-200 throws', () => {
  assert.equal(readResponse('nin', 200, { status: false, data: {} }).unreadable, true);
  assert.equal(readResponse('nin', 200, { status: true, data: {} }).unreadable, true);
  assert.throws(() => readResponse('nin', 401, null), /HTTP 401/);
});

test('matching: name, date of birth and face are each checked, with the reason', () => {
  const rec = readResponse('nin', 200, ninReply());
  assert.deepEqual(matchId(rec, 'Chidera Anita Johnson', '1998-05-22'), { result: 'match' });
  assert.deepEqual(matchId(rec, 'Ada Obi', '1998-05-22'), { result: 'mismatch', reason: 'name' });
  assert.deepEqual(matchId(rec, 'Chidera Anita Johnson', '1999-01-01'), { result: 'mismatch', reason: 'dob' });
  const noFace = readResponse('nin', 200, ninReply({ face_data: { status: false, confidence: 40 } }));
  assert.deepEqual(matchId(noFace, 'Chidera Anita Johnson', '1998-05-22'), { result: 'mismatch', reason: 'face' });
});

test('an unreadable record is unchecked, never a rejection', () => {
  assert.deepEqual(matchId({ unreadable: true }, 'Chidera Johnson', '1998-05-22'), { result: 'unchecked' });
});

test('no key: the check is off; other ID types are manual', async () => {
  assert.deepEqual(await checkKycId({ idType: 'NIN', idNo: '12345678901', accountName: 'A B', dob: '1998-05-22', selfieB64: 'QUJD' }, { env: {} }), { result: 'off' });
  assert.deepEqual(await checkKycId({ idType: 'Voter\'s Card', idNo: 'X', accountName: 'A B', dob: '1998-05-22' }, { env: { PREMBLY_SECRET_KEY: 'k' } }), { result: 'manual' });
});

test('a NIN check sends the key in the header and matches the face in one call', async () => {
  let sent;
  const fetchImpl = async (url, opts) => { sent = { url, opts }; return { status: 200, json: async () => ninReply() }; };
  const r = await checkKycId({ idType: 'NIN', idNo: '12345678901', accountName: 'Chidera Anita Johnson', dob: '1998-05-22', selfieB64: 'QUJD' },
    { env: { PREMBLY_SECRET_KEY: 'secret-1' }, fetchImpl });
  assert.equal(r.result, 'match');
  assert.equal(sent.url, 'https://api.prembly.com/api/v1/verification/api/nin_w_face/');
  assert.equal(sent.opts.headers['X-API-Key'], 'secret-1');
  assert.equal(JSON.parse(sent.opts.body).image, 'QUJD');
});

test('Prembly trouble is unchecked and flagged as a failure, never a rejection', async () => {
  const r = await checkKycId({ idType: 'NIN', idNo: '12345678901', accountName: 'A B', dob: '1998-05-22', selfieB64: 'QUJD' },
    { env: { PREMBLY_SECRET_KEY: 'k' }, fetchImpl: async () => { throw new Error('network down'); } });
  assert.deepEqual(r, { result: 'unchecked', failed: true });
});
