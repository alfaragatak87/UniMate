import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import {
  AI_CAPABILITIES,
  AI_PROVIDER_ERROR_CODES,
  AI_PROVIDERS,
} from '../shared/ai/contracts.mjs';
import {
  NVIDIA_CHAT_MODEL_ID,
  NVIDIA_DEFAULT_REMOTE_MODEL,
} from '../shared/ai/modelCatalog.mjs';
import { assertValidAIRequest } from '../shared/ai/validation.mjs';
import {
  createNvidiaProviderAdapter,
  listNvidiaModels,
} from '../gateway/ai/providers/nvidiaProviderAdapter.mjs';
import { createProviderHttpTransport } from '../gateway/ai/providers/providerHttpTransport.mjs';
import {
  SYNTHETIC_ANALYTICS_REQUEST,
  SYNTHETIC_CHAT_REQUEST,
  SYNTHETIC_DOCUMENT_REQUEST,
  SYNTHETIC_RESULTS_BY_CAPABILITY,
} from './fixtures/aiFixtures.mjs';

// Semua data di berkas ini sintetis. Tidak ada request ke integrate.api.nvidia.com:
// fetchFn membelokkan URL ke server HTTP palsu di 127.0.0.1.
const SYNTHETIC_CREDENTIAL = 'synthetic-nvidia-credential-not-real';
const OUTPUT_TOKENS = Object.freeze({
  [AI_CAPABILITIES.CHAT]: 512,
  [AI_CAPABILITIES.ANALYTICS]: 768,
  [AI_CAPABILITIES.DOCUMENT_SCAN]: 1024,
});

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

function chatCompletion(content, finishReason = 'stop') {
  return {
    id: 'chatcmpl-synthetic',
    object: 'chat.completion',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  };
}

async function startFakeServer(handler) {
  const requests = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const record = {
        method: req.method,
        path: req.url,
        headers: req.headers,
        body: raw.length > 0 ? JSON.parse(raw) : null,
      };
      requests.push(record);
      handler(record, res);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const fetchFn = (url, init) => {
    const parsed = new URL(url);
    assert.equal(parsed.hostname, 'integrate.api.nvidia.com');
    return fetch(`http://127.0.0.1:${port}${parsed.pathname}`, init);
  };
  return {
    requests,
    transport: createProviderHttpTransport({ fetchFn }),
    close: () => new Promise(resolve => {
      server.closeAllConnections?.();
      server.close(resolve);
    }),
  };
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function createAdapter(transport, extra = {}) {
  return createNvidiaProviderAdapter({
    model: NVIDIA_CHAT_MODEL_ID,
    transport,
    timeoutMs: 1_000,
    outputTokens: OUTPUT_TOKENS,
    ...extra,
  });
}

test('request NVIDIA sintetis lolos kontrak AI (provider aktif selain Gemini)', () => {
  assert.doesNotThrow(() => assertValidAIRequest(nvidiaRequest(SYNTHETIC_CHAT_REQUEST)));
  assert.doesNotThrow(() => assertValidAIRequest(nvidiaRequest(SYNTHETIC_ANALYTICS_REQUEST)));
});

test('sukses: payload chat completions benar dan credential hanya di header', async t => {
  // Chat dijawab sebagai teks biasa lalu dibungkus { message } oleh adapter.
  const replyText = 'Halo! Ini jawaban sintetis.';
  const expected = { message: replyText };
  const server = await startFakeServer((_req, res) => sendJson(res, 200, chatCompletion(replyText)));
  t.after(server.close);

  const request = nvidiaRequest(SYNTHETIC_CHAT_REQUEST);
  const result = await createAdapter(server.transport).execute({ request, credential: SYNTHETIC_CREDENTIAL });

  assert.equal(result.provider, AI_PROVIDERS.NVIDIA);
  assert.equal(result.modelId, NVIDIA_CHAT_MODEL_ID);
  assert.deepEqual(result.result, expected);

  assert.equal(server.requests.length, 1);
  const call = server.requests[0];
  assert.equal(call.method, 'POST');
  assert.equal(call.path, '/v1/chat/completions');
  assert.equal(call.headers.authorization, `Bearer ${SYNTHETIC_CREDENTIAL}`);
  assert.equal(JSON.stringify(call.body).includes(SYNTHETIC_CREDENTIAL), false);
  assert.equal(call.body.model, NVIDIA_DEFAULT_REMOTE_MODEL);
  assert.equal(call.body.stream, false);
  assert.equal(call.body.max_tokens, OUTPUT_TOKENS[AI_CAPABILITIES.CHAT]);
  assert.equal(call.body.temperature, 0.7);
  assert.deepEqual(call.body.messages.map(message => message.role), ['system', 'user']);
  assert.equal(call.body.messages.every(message => typeof message.content === 'string'), true);
});

test('ID model jarak jauh mengikuti pengaturan pengguna', async t => {
  const expected = SYNTHETIC_RESULTS_BY_CAPABILITY[AI_CAPABILITIES.CHAT];
  const server = await startFakeServer((_req, res) => sendJson(res, 200, chatCompletion(JSON.stringify(expected))));
  t.after(server.close);

  const adapter = createAdapter(server.transport, { resolveRemoteModel: () => 'nvidia/synthetic-other-model' });
  await adapter.execute({ request: nvidiaRequest(SYNTHETIC_CHAT_REQUEST), credential: SYNTHETIC_CREDENTIAL });
  assert.equal(server.requests[0].body.model, 'nvidia/synthetic-other-model');
});

test('ID model jarak jauh yang tidak sah ditolak sebelum ada request', async t => {
  const server = await startFakeServer((_req, res) => sendJson(res, 200, chatCompletion('{}')));
  t.after(server.close);

  for (const bad of ['', 'https://evil.example/model', 'model dengan spasi', '../etc/passwd', 'x'.repeat(200)]) {
    const adapter = createAdapter(server.transport, { resolveRemoteModel: () => bad });
    await assert.rejects(
      adapter.execute({ request: nvidiaRequest(SYNTHETIC_CHAT_REQUEST), credential: SYNTHETIC_CREDENTIAL }),
      error => error.code === AI_PROVIDER_ERROR_CODES.INVALID_REQUEST,
    );
  }
  assert.equal(server.requests.length, 0);
});

test('jawaban analitik berisi blok berpikir dan pagar kode tetap terbaca sebagai JSON', async t => {
  const expected = SYNTHETIC_RESULTS_BY_CAPABILITY[AI_CAPABILITIES.ANALYTICS];
  const content = `<think>menimbang jawaban sintetis</think>\n\`\`\`json\n${JSON.stringify(expected)}\n\`\`\``;
  const server = await startFakeServer((_req, res) => sendJson(res, 200, chatCompletion(content)));
  t.after(server.close);

  const result = await createAdapter(server.transport).execute({
    request: nvidiaRequest(SYNTHETIC_ANALYTICS_REQUEST),
    credential: SYNTHETIC_CREDENTIAL,
  });
  assert.deepEqual(result.result, expected);
});

test('401 menjadi auth_failed, 429 menjadi rate_limited', async t => {
  for (const [status, code] of [
    [401, AI_PROVIDER_ERROR_CODES.AUTH_FAILED],
    [403, AI_PROVIDER_ERROR_CODES.AUTH_FAILED],
    [429, AI_PROVIDER_ERROR_CODES.RATE_LIMITED],
  ]) {
    const server = await startFakeServer((_req, res) => sendJson(res, status, { detail: 'synthetic error' }));
    await assert.rejects(
      createAdapter(server.transport).execute({
        request: nvidiaRequest(SYNTHETIC_CHAT_REQUEST),
        credential: SYNTHETIC_CREDENTIAL,
      }),
      error => error.code === code,
    );
    await server.close();
  }
  t.diagnostic('status 401, 403, 429 dipetakan ke kode error provider yang netral');
});

test('jawaban rusak ditolak sebagai invalid_response', async () => {
  // Diuji lewat analitik (JSON ketat): teks biasa adalah jawaban sah untuk chat.
  const broken = [
    [200, 'bukan-json'],
    [200, { object: 'chat.completion' }],
    [200, chatCompletion('ini teks biasa, bukan JSON')],
    [200, chatCompletion(JSON.stringify({ tidakSesuaiSchema: true }))],
    [200, chatCompletion(JSON.stringify(SYNTHETIC_RESULTS_BY_CAPABILITY[AI_CAPABILITIES.ANALYTICS]), 'length')],
  ];
  for (const [status, body] of broken) {
    const server = await startFakeServer((_req, res) => sendJson(res, status, body));
    await assert.rejects(
      createAdapter(server.transport).execute({
        request: nvidiaRequest(SYNTHETIC_ANALYTICS_REQUEST),
        credential: SYNTHETIC_CREDENTIAL,
      }),
      error => error.code === AI_PROVIDER_ERROR_CODES.INVALID_RESPONSE,
    );
    await server.close();
  }
});

test('server yang tidak menjawab berakhir sebagai timeout', async t => {
  const pending = [];
  const server = await startFakeServer((_req, res) => { pending.push(res); });
  t.after(async () => {
    for (const res of pending) res.destroy();
    await server.close();
  });

  await assert.rejects(
    createAdapter(server.transport).execute({
      request: nvidiaRequest(SYNTHETIC_CHAT_REQUEST),
      credential: SYNTHETIC_CREDENTIAL,
    }),
    error => error.code === AI_PROVIDER_ERROR_CODES.TIMEOUT,
  );
});

test('pemindaian dokumen ditolak tanpa request karena model NVIDIA hanya teks', async t => {
  const server = await startFakeServer((_req, res) => sendJson(res, 200, chatCompletion('{}')));
  t.after(server.close);

  await assert.rejects(
    createAdapter(server.transport).execute({
      request: { ...structuredClone(SYNTHETIC_DOCUMENT_REQUEST), selection: { ...SYNTHETIC_DOCUMENT_REQUEST.selection } },
      credential: SYNTHETIC_CREDENTIAL,
    }),
    error => error.code === AI_PROVIDER_ERROR_CODES.INVALID_REQUEST,
  );
  assert.equal(server.requests.length, 0);
});

test('Test koneksi: GET /v1/models mengembalikan daftar ID model yang rapi', async t => {
  const server = await startFakeServer((_req, res) => sendJson(res, 200, {
    object: 'list',
    data: [
      { id: 'nvidia/zeta-synthetic', object: 'model' },
      { id: NVIDIA_DEFAULT_REMOTE_MODEL, object: 'model' },
      { id: 'nvidia/zeta-synthetic', object: 'model' },
      { id: 42 },
      { tanpaId: true },
    ],
  }));
  t.after(server.close);

  const models = await listNvidiaModels({
    transport: server.transport,
    credential: SYNTHETIC_CREDENTIAL,
    timeoutMs: 1_000,
  });
  assert.deepEqual(models, [NVIDIA_DEFAULT_REMOTE_MODEL, 'nvidia/zeta-synthetic']);
  const call = server.requests[0];
  assert.equal(call.method, 'GET');
  assert.equal(call.path, '/v1/models');
  assert.equal(call.body, null);
  assert.equal(call.headers.authorization, `Bearer ${SYNTHETIC_CREDENTIAL}`);
});

test('Test koneksi: kunci ditolak menjadi auth_failed', async t => {
  const server = await startFakeServer((_req, res) => sendJson(res, 401, { detail: 'synthetic unauthorized' }));
  t.after(server.close);

  await assert.rejects(
    listNvidiaModels({ transport: server.transport, credential: SYNTHETIC_CREDENTIAL, timeoutMs: 1_000 }),
    error => error.code === AI_PROVIDER_ERROR_CODES.AUTH_FAILED,
  );
});

test('tanpa fallback otomatis: NVIDIA gagal, Gemini tidak pernah dipanggil', async () => {
  const { createAIRouter } = await import('../gateway/ai/router.mjs');
  const { AI_DEFAULT_MODEL_ID } = await import('../shared/ai/modelCatalog.mjs');
  const calls = [];
  const router = createAIRouter({
    providers: {
      [AI_DEFAULT_MODEL_ID]: {
        name: AI_PROVIDERS.GEMINI,
        modelId: AI_DEFAULT_MODEL_ID,
        async generate() {
          calls.push('gemini');
          return { provider: AI_PROVIDERS.GEMINI, modelId: AI_DEFAULT_MODEL_ID, result: SYNTHETIC_RESULTS_BY_CAPABILITY.chat };
        },
      },
      [NVIDIA_CHAT_MODEL_ID]: {
        name: AI_PROVIDERS.NVIDIA,
        modelId: NVIDIA_CHAT_MODEL_ID,
        async generate() {
          calls.push('nvidia');
          throw Object.assign(new Error('synthetic'), { code: AI_PROVIDER_ERROR_CODES.RATE_LIMITED });
        },
      },
    },
  });
  const response = await router.route(nvidiaRequest(SYNTHETIC_CHAT_REQUEST));
  assert.equal(response.success, false);
  assert.equal(response.error.code, 'rate_limited');
  assert.equal(response.error.fallbackReason, null);
  assert.equal(/Gemini/u.test(response.error.message), false);
  assert.deepEqual(calls, ['nvidia']);
});
