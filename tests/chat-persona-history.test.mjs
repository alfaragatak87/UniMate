import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AI_CAPABILITIES,
  AI_LIMITS,
  AI_PROVIDER_ERROR_CODES,
  AI_PROVIDERS,
} from '../shared/ai/contracts.mjs';
import { NVIDIA_CHAT_MODEL_ID } from '../shared/ai/modelCatalog.mjs';
import { assertValidAIRequest } from '../shared/ai/validation.mjs';
import {
  CHAT_TEMPERATURE,
  STRUCTURED_TEMPERATURE,
  createProviderPrompt,
} from '../gateway/ai/providers/providerAdapterSupport.mjs';
import { createNvidiaProviderAdapter } from '../gateway/ai/providers/nvidiaProviderAdapter.mjs';
import { createGeminiProviderAdapter } from '../gateway/ai/providers/geminiProviderAdapter.mjs';
import { buildChatHistory } from '../src/services/aiChatHistory.js';
import { SAFE_LINK, parseBlocks } from '../src/components/markdownBlocks.js';
import {
  SYNTHETIC_ANALYTICS_REQUEST,
  SYNTHETIC_CHAT_REQUEST,
  SYNTHETIC_RESULTS_BY_CAPABILITY,
} from './fixtures/aiFixtures.mjs';

// Semua data sintetis; transport palsu tidak melakukan request jaringan.
const CREDENTIAL = 'synthetic-credential-not-real';
const HISTORY = Object.freeze([
  { role: 'user', content: 'Halo, aku mau tanya soal jadwal belajar.' },
  { role: 'assistant', content: 'Boleh, mau mulai dari mata kuliah apa?' },
]);

function withHistory(request, history) {
  return { ...structuredClone(request), input: { ...structuredClone(request.input), history } };
}

function nvidiaRequest(base) {
  return {
    ...structuredClone(base),
    selection: {
      ...structuredClone(base.selection),
      mode: 'manual',
      provider: AI_PROVIDERS.NVIDIA,
      modelId: NVIDIA_CHAT_MODEL_ID,
    },
  };
}

function fakeTransport(body) {
  const calls = [];
  return {
    calls,
    send: async request => {
      calls.push(request);
      return { ok: true, status: 200, body };
    },
  };
}

function nvidiaBody(content) {
  return { choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] };
}

test('request chat dengan riwayat valid, tanpa riwayat tetap valid', () => {
  assert.doesNotThrow(() => assertValidAIRequest(SYNTHETIC_CHAT_REQUEST));
  assert.doesNotThrow(() => assertValidAIRequest(withHistory(SYNTHETIC_CHAT_REQUEST, [...HISTORY])));
  assert.doesNotThrow(() => assertValidAIRequest(withHistory(SYNTHETIC_CHAT_REQUEST, [])));
});

test('riwayat chat yang rusak ditolak', () => {
  const bad = [
    [{ role: 'system', content: 'x' }],
    [{ role: 'user', content: '' }],
    [{ role: 'user', content: 'x'.repeat(AI_LIMITS.CHAT_HISTORY_MESSAGE_CHARACTERS + 1) }],
    [{ role: 'user', content: 'x', extra: true }],
    Array.from({ length: AI_LIMITS.CHAT_HISTORY_MESSAGES + 1 }, () => ({ role: 'user', content: 'x' })),
    'bukan array',
  ];
  for (const history of bad) {
    assert.throws(() => assertValidAIRequest(withHistory(SYNTHETIC_CHAT_REQUEST, history)));
  }
});

test('prompt chat memakai persona asisten belajar, teks biasa, dan pesan apa adanya', () => {
  const request = withHistory(SYNTHETIC_CHAT_REQUEST, [...HISTORY]);
  const prompt = createProviderPrompt(request);

  assert.equal(prompt.responseFormat, 'text');
  assert.equal(prompt.temperature, CHAT_TEMPERATURE);
  assert.equal(prompt.userText, request.input.message);
  assert.deepEqual(prompt.history, HISTORY);
  assert.match(prompt.instructions, /asisten belajar/u);
  assert.match(prompt.instructions, /Jangan menolak permintaan pengguna/u);
  assert.doesNotMatch(prompt.instructions, /adalah backend/iu);
  assert.doesNotMatch(prompt.instructions, /JSON/u);
});

test('prompt analitik tetap meminta JSON dan tidak memakai mode teks', () => {
  const prompt = createProviderPrompt(SYNTHETIC_ANALYTICS_REQUEST);
  assert.notEqual(prompt.responseFormat, 'text');
  assert.match(prompt.instructions, /JSON/u);
});

test('NVIDIA: riwayat dikirim berurutan, suhu chat, jawaban Markdown dibungkus { message }', async () => {
  const markdown = '**Siap!** Ini langkahnya:\n\n- Catat jadwal\n- Bagi per hari';
  const transport = fakeTransport(nvidiaBody(`<think>rahasia</think>\n${markdown}`));
  const adapter = createNvidiaProviderAdapter({ model: NVIDIA_CHAT_MODEL_ID, transport });
  const request = withHistory(nvidiaRequest(SYNTHETIC_CHAT_REQUEST), [...HISTORY]);

  const output = await adapter.execute({ request, credential: CREDENTIAL });

  const [call] = transport.calls;
  assert.deepEqual(
    call.body.messages.map(message => message.role),
    ['system', 'user', 'assistant', 'user'],
  );
  assert.equal(call.body.messages[1].content, HISTORY[0].content);
  assert.equal(call.body.messages[3].content, request.input.message);
  assert.equal(call.body.temperature, CHAT_TEMPERATURE);
  assert.deepEqual(output.result, { message: markdown });
});

test('NVIDIA: analitik tetap bersuhu rendah dan memakai JSON', async () => {
  const analytics = SYNTHETIC_RESULTS_BY_CAPABILITY[AI_CAPABILITIES.ANALYTICS];
  const transport = fakeTransport(nvidiaBody(JSON.stringify(analytics)));
  const adapter = createNvidiaProviderAdapter({ model: NVIDIA_CHAT_MODEL_ID, transport });

  const output = await adapter.execute({
    request: nvidiaRequest(SYNTHETIC_ANALYTICS_REQUEST),
    credential: CREDENTIAL,
  });

  assert.equal(transport.calls[0].body.temperature, STRUCTURED_TEMPERATURE);
  assert.deepEqual(output.result, analytics);
});

test('NVIDIA: jawaban chat kosong ditolak sebagai respons tidak valid', async () => {
  const adapter = createNvidiaProviderAdapter({
    model: NVIDIA_CHAT_MODEL_ID,
    transport: fakeTransport(nvidiaBody('<think>hanya berpikir</think>')),
  });
  await assert.rejects(
    adapter.execute({ request: nvidiaRequest(SYNTHETIC_CHAT_REQUEST), credential: CREDENTIAL }),
    error => error.code === AI_PROVIDER_ERROR_CODES.INVALID_RESPONSE,
  );
});

test('Gemini: riwayat memakai peran model, chat tanpa paksaan JSON, jawaban dibungkus { message }', async () => {
  const transport = fakeTransport({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Tentu, ayo mulai.' }] } }],
  });
  const request = withHistory(SYNTHETIC_CHAT_REQUEST, [...HISTORY]);
  const adapter = createGeminiProviderAdapter({ model: request.selection.modelId, transport });

  const output = await adapter.execute({ request, credential: CREDENTIAL });

  const { body } = transport.calls[0];
  assert.deepEqual(body.contents.map(content => content.role), ['user', 'model', 'user']);
  assert.equal(body.contents[2].parts[0].text, request.input.message);
  assert.equal(body.generationConfig.temperature, CHAT_TEMPERATURE);
  assert.equal(body.generationConfig.responseMimeType, undefined);
  assert.equal(body.generationConfig.responseJsonSchema, undefined);
  assert.deepEqual(output.result, { message: 'Tentu, ayo mulai.' });
});

test('buildChatHistory: hanya balasan sukses, mulai dari pengguna, dibatasi, tanpa mutasi', () => {
  const messages = Object.freeze([
    Object.freeze({ role: 'bot', text: 'sisa lama', providerStatus: 'NVIDIA NIM' }),
    Object.freeze({ role: 'user', text: '  pertanyaan satu  ' }),
    Object.freeze({ role: 'bot', text: 'jawaban satu', providerStatus: 'NVIDIA NIM' }),
    Object.freeze({ role: 'user', text: 'pertanyaan dua' }),
    Object.freeze({ role: 'bot', text: 'Maaf, layanan AI belum tersedia.', providerStatus: null }),
    Object.freeze({ role: 'user', text: '' }),
  ]);

  assert.deepEqual(buildChatHistory(messages), [
    { role: 'user', content: 'pertanyaan satu' },
    { role: 'assistant', content: 'jawaban satu' },
    { role: 'user', content: 'pertanyaan dua' },
  ]);
  assert.deepEqual(buildChatHistory(messages, { maxMessages: 2 }), [
    { role: 'user', content: 'pertanyaan dua' },
  ]);
  assert.equal(buildChatHistory(messages, { maxCharacters: 5 })[0].content, 'perta');
  assert.deepEqual(buildChatHistory(null), []);
});

test('parseBlocks: judul, daftar, kode, kutipan, dan paragraf', () => {
  const blocks = parseBlocks([
    '## Rencana',
    'Baris satu',
    'baris dua',
    '',
    '- a',
    '- b',
    '',
    '1. satu',
    '2. dua',
    '',
    '> kutipan',
    '',
    '```js',
    'const x = 1;',
    '```',
  ].join('\n'));

  assert.deepEqual(blocks.map(block => block.type), ['heading', 'p', 'ul', 'ol', 'quote', 'code']);
  assert.deepEqual(blocks[1].lines, ['Baris satu', 'baris dua']);
  assert.deepEqual(blocks[2].items, ['a', 'b']);
  assert.equal(blocks[5].text, 'const x = 1;');
});

test('tautan Markdown hanya http, https, dan mailto', () => {
  assert.equal(SAFE_LINK.test('https://contoh.id'), true);
  assert.equal(SAFE_LINK.test('mailto:a@contoh.id'), true);
  assert.equal(SAFE_LINK.test('javascript:alert(1)'), false);
  assert.equal(SAFE_LINK.test('data:text/html,x'), false);
});
