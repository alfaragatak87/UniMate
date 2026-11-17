import test from 'node:test';
import assert from 'node:assert/strict';

import {
  detectCredentialProvider,
  normalizeCredentialInput,
} from '../shared/credentials/providerDetection.mjs';

// Semua nilai di bawah sintetis dan hanya meniru awalan serta pola karakter, bukan kunci asli.
const FAKE_NVIDIA = `nvapi-${'A1b2C3d4'.repeat(6)}`;
const FAKE_GEMINI = `AIza${'Sy1_-'.repeat(7)}`;
const FAKE_OPENAI = `sk-${'abcDEF123'.repeat(4)}`;
const FAKE_OPENAI_PROJECT = `sk-proj-${'abcDEF123_-'.repeat(4)}`;

test('awalan nvapi- dikenali sebagai NVIDIA NIM', () => {
  assert.equal(detectCredentialProvider(FAKE_NVIDIA), 'nvidia');
});

test('awalan AIza dikenali sebagai Gemini', () => {
  assert.equal(detectCredentialProvider(FAKE_GEMINI), 'gemini');
});

test('awalan sk- dan sk-proj- dikenali sebagai OpenAI', () => {
  assert.equal(detectCredentialProvider(FAKE_OPENAI), 'openai');
  assert.equal(detectCredentialProvider(FAKE_OPENAI_PROJECT), 'openai');
});

test('spasi dan baris baru di tepi hasil tempel diabaikan', () => {
  assert.equal(detectCredentialProvider(`  ${FAKE_NVIDIA}\n`), 'nvidia');
  assert.equal(normalizeCredentialInput(`\t${FAKE_GEMINI} \r\n`), FAKE_GEMINI);
});

test('format lain tidak dikenali, termasuk kunci penyedia yang tidak didukung', () => {
  const unknown = [
    '',
    '   ',
    'abc',
    'nvapi-pendek',
    `sk-ant-${'abcDEF123'.repeat(4)}`,
    `xoxb-${'abc123'.repeat(8)}`,
    `${FAKE_NVIDIA} ${FAKE_NVIDIA}`,
    `nvapi-${'a'.repeat(10)} ${'b'.repeat(20)}`,
  ];
  for (const value of unknown) assert.equal(detectCredentialProvider(value), null);
});

test('masukan bukan string tidak melempar galat', () => {
  for (const value of [null, undefined, 42, {}, []]) {
    assert.equal(detectCredentialProvider(value), null);
    assert.equal(normalizeCredentialInput(value), '');
  }
});

test('deteksi tidak mengubah masukan', () => {
  const original = `  ${FAKE_NVIDIA}  `;
  detectCredentialProvider(original);
  assert.equal(original, `  ${FAKE_NVIDIA}  `);
});
