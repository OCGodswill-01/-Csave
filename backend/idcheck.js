'use strict';
// Automatic ID check through Prembly (https://prembly.com). It works once PREMBLY_SECRET_KEY is set in Render.
// Automatic today: NIN (name, date of birth and a selfie match in one call) and driver's licence (name and date of birth).
// Voter's card and passport need fields the KYC form does not collect yet, so staff check those by hand.
// Staff still approve every member. This only gives them a result to look at, and it never approves anyone.
// The name and date rules are shared with namecheck.js and are pure functions, so they are tested without a network.

const { namesMatch, isoDate } = require('./namecheck');

const BASE = 'https://api.prembly.com';
const pick = (o, ...keys) => { for (const k of keys) if (o && o[k] != null && String(o[k]).trim() !== '') return o[k]; return undefined; };

// Which Prembly check to run for the ID type a member picked. Anything else is checked by hand.
function channelFor(idType) {
  const t = String(idType || '').toLowerCase();
  if (t === 'nin') return 'nin';
  if (t.includes('driver')) return 'driver';
  return null;
}

// The request for a channel. The NIN check carries the member's selfie, so Prembly matches the face in the same call.
function buildRequest(kind, { idNo, accountName, selfieB64 }) {
  if (kind === 'nin') {
    if (!selfieB64) return null;
    return { path: '/api/v1/verification/api/nin_w_face/', body: { number: idNo, image: selfieB64 } };
  }
  if (kind === 'driver') {
    const words = String(accountName || '').trim().split(/\s+/).filter(Boolean);
    if (words.length < 2) return null;     // we need a first and a last name to ask the licence register
    return { path: '/api/v1/verification/api/drivers_license_ng/', body: { number: idNo, first_name: words[0], last_name: words[words.length - 1] } };
  }
  return null;
}

// Reads a Prembly reply. Throws when Prembly is unavailable or refuses us (bad key, no balance, server error),
// so a failure is never confused with a result. Returns { unreadable: true } when the reply has no usable record.
function readResponse(kind, status, json) {
  if (status !== 200) throw new Error(`ID service unavailable (HTTP ${status})`);
  if (!json || json.status !== true || !json.data || typeof json.data !== 'object') return { unreadable: true };
  const d = json.data;
  if (kind === 'nin') {
    const nd = d.nin_data;
    if (!nd || typeof nd !== 'object') return { unreadable: true };
    const face = d.face_data || nd.face_data;
    return {
      first: pick(nd, 'firstname', 'first_name'), middle: pick(nd, 'middlename', 'middle_name'),
      last: pick(nd, 'surname', 'lastname', 'last_name'), dob: pick(nd, 'birthdate', 'date_of_birth'),
      faceMatched: face ? face.status === true : undefined, confidence: face ? face.confidence : undefined,
    };
  }
  if (kind === 'driver') {
    return {
      first: pick(d, 'firstname', 'first_name'), middle: pick(d, 'middlename', 'middle_name'),
      last: pick(d, 'lastname', 'surname', 'last_name'), dob: pick(d, 'birthdate', 'date_of_birth'),
    };
  }
  return { unreadable: true };
}

// { result: 'match' } or { result: 'mismatch', reason: 'name' | 'dob' | 'face' }.
// A record whose name we cannot read is 'unchecked', never a mismatch, so an unexpected reply can never wrongly reject a member.
function matchId(rec, accountName, enteredDob) {
  if (rec.unreadable || !rec.first || !rec.last) return { result: 'unchecked' };
  if (!namesMatch(accountName, rec.first, rec.middle, rec.last)) return { result: 'mismatch', reason: 'name' };
  const theirs = isoDate(rec.dob), ours = isoDate(enteredDob);
  if (theirs && ours && theirs !== ours) return { result: 'mismatch', reason: 'dob' };
  if (rec.faceMatched === false) return { result: 'mismatch', reason: 'face' };
  return { result: 'match' };
}

/**
 * result: 'match' | 'mismatch' | 'unchecked' | 'off' (no key yet) | 'manual' (ID type not checked automatically).
 * failed: true when Prembly did not answer properly (used by the health monitor). Never logs the reply: it holds personal data.
 */
async function checkKycId({ idType, idNo, accountName, dob, selfieB64 }, deps = {}) {
  const env = deps.env || process.env;
  const kind = channelFor(idType);
  if (!kind) return { result: 'manual' };
  if (!env.PREMBLY_SECRET_KEY) return { result: 'off' };
  const req = buildRequest(kind, { idNo, accountName, selfieB64 });
  if (!req) return { result: 'unchecked' };
  const fetchImpl = deps.fetchImpl || fetch;
  try {
    const res = await fetchImpl(BASE + req.path, {
      method: 'POST',
      headers: { 'X-API-Key': env.PREMBLY_SECRET_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(deps.timeoutMs || 30000),
    });
    const json = await res.json().catch(() => null);
    return matchId(readResponse(kind, res.status, json), accountName, dob);
  } catch (e) {
    console.error('ID check unavailable:', e.message);
    return { result: 'unchecked', failed: true };
  }
}

module.exports = { channelFor, buildRequest, readResponse, matchId, checkKycId };
