import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import {
  PRIVACY_CONSENT_STORAGE_KEY,
  PRIVACY_POLICY_VERSION,
  acceptPrivacyPolicy,
  hasCurrentPrivacyConsent,
  readPrivacyConsent,
  revokePrivacyConsent,
} from '../src/services/privacyConsent.js';
import { PRIVACY_POLICY_SECTIONS } from '../src/content/privacyPolicy.js';

function createStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
    raw: key => data.get(key),
  };
}

const FIXED_NOW = new Date('2026-11-17T09:40:00.000Z');

test('tanpa catatan, persetujuan dianggap belum ada', () => {
  const storage = createStorage();
  assert.equal(readPrivacyConsent(storage), null);
  assert.equal(hasCurrentPrivacyConsent(storage), false);
});

test('menyetujui menyimpan versi dan waktu ISO saja', () => {
  const storage = createStorage();
  const result = acceptPrivacyPolicy(storage, FIXED_NOW);

  assert.equal(result.persisted, true);
  assert.deepEqual(JSON.parse(storage.raw(PRIVACY_CONSENT_STORAGE_KEY)), {
    version: PRIVACY_POLICY_VERSION,
    acceptedAt: '2026-11-17T09:40:00.000Z',
  });
  assert.equal(hasCurrentPrivacyConsent(storage), true);
  assert.equal(readPrivacyConsent(storage).acceptedAt, '2026-11-17T09:40:00.000Z');
});

test('mencabut menghapus catatan sehingga aplikasi terkunci lagi', () => {
  const storage = createStorage();
  acceptPrivacyPolicy(storage, FIXED_NOW);
  revokePrivacyConsent(storage);

  assert.equal(storage.raw(PRIVACY_CONSENT_STORAGE_KEY), undefined);
  assert.equal(hasCurrentPrivacyConsent(storage), false);
});

test('catatan rusak, bentuk salah, atau versi tidak valid dianggap belum menyetujui', () => {
  const invalidRecords = [
    'bukan json',
    '{}',
    'null',
    JSON.stringify({ version: 0, acceptedAt: '2026-11-17T09:40:00.000Z' }),
    JSON.stringify({ version: '1', acceptedAt: '2026-11-17T09:40:00.000Z' }),
    JSON.stringify({ version: 1 }),
    JSON.stringify({ version: 1, acceptedAt: 'kemarin' }),
  ];
  for (const raw of invalidRecords) {
    const storage = createStorage({ [PRIVACY_CONSENT_STORAGE_KEY]: raw });
    assert.equal(hasCurrentPrivacyConsent(storage), false, raw);
  }
});

test('penyimpanan yang menolak tulis memakai cadangan memori dan tetap bisa dicabut', () => {
  const storage = createStorage();
  storage.setItem = () => { throw new Error('quota'); };

  const result = acceptPrivacyPolicy(storage, FIXED_NOW);
  assert.equal(result.persisted, false);
  assert.equal(hasCurrentPrivacyConsent(storage), true);

  revokePrivacyConsent(storage);
  assert.equal(hasCurrentPrivacyConsent(storage), false);
});

test('kebijakan memuat izin AI umum dan mempertahankan izin per dokumen', () => {
  const ids = PRIVACY_POLICY_SECTIONS.map(section => section.id);
  assert.equal(new Set(ids).size, ids.length);

  const ai = PRIVACY_POLICY_SECTIONS.find(section => section.id === 'ai');
  assert.ok(ai);
  const text = [...ai.paragraphs, ...ai.items].join('\n');
  assert.match(text, /Izin umum/u);
  assert.match(text, /Izin per dokumen tetap berlaku/u);
  assert.match(text, /Gemini/u);
  assert.match(text, /NVIDIA/u);
  assert.match(text, /mencabut izin/u);
});

test('gerbang dipasang di App, Free Tier awal ikut kebijakan, Settings tanpa localStorage', async () => {
  const [app, selector, settings] = await Promise.all([
    fs.readFile(new URL('../src/App.jsx', import.meta.url), 'utf8'),
    fs.readFile(new URL('../src/components/AIModelSelector.jsx', import.meta.url), 'utf8'),
    fs.readFile(new URL('../src/pages/Settings.jsx', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /<PrivacyGate \/>/u);
  assert.match(app, /if \(!consented\)/u);
  assert.match(selector, /useAISelection\(initialConsent = hasCurrentPrivacyConsent\(\)\)/u);
  assert.equal(settings.includes('localStorage'), false);
  assert.match(settings, /revokePrivacyConsent\(\)/u);
});
