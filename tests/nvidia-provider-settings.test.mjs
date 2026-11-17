import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import envSourceModule from '../electron/credentials/envCredentialSource.cjs';
import credentialServiceModule from '../electron/credentials/credentialService.cjs';
import fileStoreModule from '../electron/credentials/encryptedFileStore.cjs';
import settingsStoreModule from '../electron/ai/providerSettingsStore.cjs';
import settingsHandlersModule from '../electron/ipc/providerSettingsHandlers.cjs';
import { NVIDIA_DEFAULT_REMOTE_MODEL } from '../shared/ai/modelCatalog.mjs';
import { createAIProviderSettingsClient } from '../src/services/aiProviderSettingsClient.js';
import { createMockEncryptionAdapter } from './fixtures/credentialFixtures.mjs';

// Semua kunci di berkas ini sintetis dan hanya ditulis ke folder sementara milik test.
const { createEnvCredentialSource, parseEnvText } = envSourceModule;
const { createCredentialService } = credentialServiceModule;
const { createEncryptedCredentialFileStore } = fileStoreModule;
const { createAIProviderSettingsStore, PROVIDER_SETTINGS_FILE_NAME } = settingsStoreModule;
const { PROVIDER_SETTINGS_IPC_CHANNELS, registerProviderSettingsHandlers } = settingsHandlersModule;

const SYNTHETIC_ENV_NVIDIA = 'synthetic-env-nvidia-credential-0001';
const SYNTHETIC_STORED_NVIDIA = 'synthetic-stored-nvidia-credential-0002';

async function tempDir(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'unimate-d2-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

function createService(directory, fallbackCredentialSource = null) {
  return createCredentialService({
    fileStore: createEncryptedCredentialFileStore({ filePath: path.join(directory, 'ai-credentials.v1.enc.json') }),
    encryptionAdapter: createMockEncryptionAdapter(),
    now: () => new Date('2026-11-16T09:00:00.000Z'),
    fallbackCredentialSource,
  });
}

function createIpcMainMock() {
  const handlers = new Map();
  return {
    handle(channel, handler) { handlers.set(channel, handler); },
    removeHandler(channel) { handlers.delete(channel); },
    invoke(channel, ...args) { return handlers.get(channel)(...args); },
    handlers,
  };
}

const trustedPolicy = { assertTrusted() {} };
const rejectingPolicy = { assertTrusted() { throw new Error('untrusted'); } };

test('parser .env hanya membaca tiga kunci yang dikenal dan mengabaikan VITE_', () => {
  const values = parseEnvText([
    '# komentar',
    'NVIDIA_API_KEY="nilai-sintetis-berkutip-0001"',
    'export GEMINI_API_KEY=nilai-sintetis-export-0002',
    'OPENAI_API_KEY=',
    'VITE_NVIDIA_API_KEY=tidak-boleh-terbaca-0003',
    'LAIN=abc',
    'baris tanpa sama dengan',
  ].join('\r\n'));
  assert.deepEqual([...values.entries()].sort(), [
    ['GEMINI_API_KEY', 'nilai-sintetis-export-0002'],
    ['NVIDIA_API_KEY', 'nilai-sintetis-berkutip-0001'],
  ]);
});

test('sumber .env mati bila tidak diaktifkan (aplikasi terpasang)', async t => {
  const directory = await tempDir(t);
  const envPath = path.join(directory, '.env');
  await fs.writeFile(envPath, `NVIDIA_API_KEY=${SYNTHETIC_ENV_NVIDIA}\n`);
  assert.equal(await createEnvCredentialSource({ filePath: envPath, enabled: false }).read('nvidia'), null);
  assert.equal(await createEnvCredentialSource({ filePath: envPath, enabled: true }).read('nvidia'), SYNTHETIC_ENV_NVIDIA);
  assert.equal(await createEnvCredentialSource({ filePath: path.join(directory, 'tidak-ada.env'), enabled: true }).read('nvidia'), null);
  assert.equal(await createEnvCredentialSource({ filePath: envPath, enabled: true }).read('provider-asing'), null);
});

test('credentialService memakai .env hanya bila slot SafeStorage kosong', async t => {
  const directory = await tempDir(t);
  const envPath = path.join(directory, '.env');
  await fs.writeFile(envPath, `NVIDIA_API_KEY=${SYNTHETIC_ENV_NVIDIA}\n`);
  const service = createService(directory, createEnvCredentialSource({ filePath: envPath, enabled: true }));

  // Slot kosong (bahkan berkas kredensial belum ada): .env dipakai.
  const fromEnv = await service.withCredential('nvidia', credential => ({ fromEnv: credential === SYNTHETIC_ENV_NVIDIA }));
  assert.deepEqual(fromEnv, { fromEnv: true });

  // Status tetap mencerminkan SafeStorage saja; nilai .env tidak muncul di status.
  const status = await service.getStatus();
  assert.equal(status.providers.nvidia, 'missing');
  assert.equal(JSON.stringify(status).includes(SYNTHETIC_ENV_NVIDIA), false);

  // Setelah kunci disimpan lewat UI (SafeStorage), .env diabaikan.
  await service.configure({ schemaVersion: 1, provider: 'nvidia', credential: SYNTHETIC_STORED_NVIDIA });
  const fromStore = await service.withCredential('nvidia', credential => ({ fromStore: credential === SYNTHETIC_STORED_NVIDIA }));
  assert.deepEqual(fromStore, { fromStore: true });

  // Provider lain tanpa kunci di mana pun tetap credential_missing.
  await assert.rejects(service.withCredential('gemini', () => ({})), error => error.code === 'credential_missing');
});

test('tanpa sumber cadangan, slot kosong tetap credential_missing', async t => {
  const directory = await tempDir(t);
  const service = createService(directory);
  await assert.rejects(service.withCredential('nvidia', () => ({})), error => error.code === 'credential_missing');
  assert.deepEqual(Object.keys((await service.getStatus()).providers).sort(), ['gemini', 'nvidia', 'openai']);
});

test('store pengaturan memakai bawaan, menyimpan ID model sah, dan menolak yang tidak sah', async t => {
  const directory = await tempDir(t);
  const store = createAIProviderSettingsStore({ directoryPath: directory });
  const initial = await store.load();
  assert.equal(initial.storage, 'missing');
  assert.equal(store.getNvidiaModel(), NVIDIA_DEFAULT_REMOTE_MODEL);

  const updated = await store.update('nvidia/synthetic-model-v2');
  assert.equal(updated.nvidiaModel, 'nvidia/synthetic-model-v2');
  await assert.rejects(store.update('https://evil.example/x'), error => error.code === 'invalid_request');
  assert.equal(store.getNvidiaModel(), 'nvidia/synthetic-model-v2');

  const reloaded = createAIProviderSettingsStore({ directoryPath: directory });
  assert.equal((await reloaded.load()).storage, 'ready');
  assert.equal(reloaded.getNvidiaModel(), 'nvidia/synthetic-model-v2');

  await fs.writeFile(path.join(directory, PROVIDER_SETTINGS_FILE_NAME), '{ rusak');
  const corrupt = createAIProviderSettingsStore({ directoryPath: directory });
  assert.equal((await corrupt.load()).storage, 'corrupt');
  assert.equal(corrupt.getNvidiaModel(), NVIDIA_DEFAULT_REMOTE_MODEL);
});

test('IPC Test koneksi: kunci tidak keluar, error dipetakan, pengirim asing ditolak', async t => {
  const directory = await tempDir(t);
  const store = createAIProviderSettingsStore({ directoryPath: directory });
  await store.load();
  const service = createService(directory);
  await service.configure({ schemaVersion: 1, provider: 'nvidia', credential: SYNTHETIC_STORED_NVIDIA });

  const seenCredentials = [];
  let nextError = null;
  const ipcMain = createIpcMainMock();
  const registration = registerProviderSettingsHandlers({
    ipcMain,
    senderPolicy: trustedPolicy,
    settingsStore: store,
    credentialService: service,
    listModels: async ({ credential }) => {
      seenCredentials.push(credential);
      if (nextError) throw Object.assign(new Error('synthetic'), { code: nextError });
      return ['nvidia/b-synthetic', 'nvidia/a-synthetic'];
    },
  });

  const ok = await ipcMain.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.TEST, {}, { schemaVersion: 1, provider: 'nvidia' });
  assert.deepEqual(ok, { ok: true, response: { provider: 'nvidia', models: ['nvidia/b-synthetic', 'nvidia/a-synthetic'] } });
  assert.deepEqual(seenCredentials, [SYNTHETIC_STORED_NVIDIA]);
  assert.equal(JSON.stringify(ok).includes(SYNTHETIC_STORED_NVIDIA), false);

  nextError = 'provider_auth_failed';
  const denied = await ipcMain.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.TEST, {}, { schemaVersion: 1, provider: 'nvidia' });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'auth_failed');

  const wrongProvider = await ipcMain.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.TEST, {}, { schemaVersion: 1, provider: 'openai' });
  assert.equal(wrongProvider.error.code, 'invalid_request');
  registration.dispose();

  const emptyDir = await tempDir(t);
  const emptyIpc = createIpcMainMock();
  registerProviderSettingsHandlers({
    ipcMain: emptyIpc,
    senderPolicy: trustedPolicy,
    settingsStore: store,
    credentialService: createService(emptyDir),
    listModels: async () => { throw new Error('tidak boleh dipanggil tanpa kunci'); },
  });
  const noKey = await emptyIpc.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.TEST, {}, { schemaVersion: 1, provider: 'nvidia' });
  assert.equal(noKey.error.code, 'credential_missing');

  const untrustedIpc = createIpcMainMock();
  registerProviderSettingsHandlers({
    ipcMain: untrustedIpc,
    senderPolicy: rejectingPolicy,
    settingsStore: store,
    credentialService: service,
    listModels: async () => { throw new Error('tidak boleh dipanggil'); },
  });
  const rejected = await untrustedIpc.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.TEST, {}, { schemaVersion: 1, provider: 'nvidia' });
  assert.equal(rejected.error.code, 'ipc_sender_rejected');
});

test('IPC pengaturan: status dan update ID model tervalidasi', async t => {
  const directory = await tempDir(t);
  const store = createAIProviderSettingsStore({ directoryPath: directory });
  await store.load();
  const ipcMain = createIpcMainMock();
  registerProviderSettingsHandlers({
    ipcMain,
    senderPolicy: trustedPolicy,
    settingsStore: store,
    credentialService: createService(directory),
    listModels: async () => [],
  });
  const status = await ipcMain.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.SETTINGS, {}, { schemaVersion: 1, operation: 'status' });
  assert.equal(status.response.nvidiaModel, NVIDIA_DEFAULT_REMOTE_MODEL);
  const updated = await ipcMain.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.SETTINGS, {}, {
    schemaVersion: 1, operation: 'update', nvidiaModel: 'nvidia/synthetic-model-v3',
  });
  assert.equal(updated.response.nvidiaModel, 'nvidia/synthetic-model-v3');
  const invalid = await ipcMain.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.SETTINGS, {}, {
    schemaVersion: 1, operation: 'update', nvidiaModel: 'bukan model',
  });
  assert.equal(invalid.error.code, 'invalid_request');
  const extraKey = await ipcMain.invoke(PROVIDER_SETTINGS_IPC_CHANNELS.SETTINGS, {}, {
    schemaVersion: 1, operation: 'status', bocor: true,
  });
  assert.equal(extraKey.error.code, 'invalid_request');
});

test('klien renderer: Web/PWA mendapat desktop_required, desktop memvalidasi jawaban', async () => {
  const webClient = createAIProviderSettingsClient({ getBridge: () => undefined });
  assert.equal(webClient.isAvailable(), false);
  await assert.rejects(webClient.getStatus(), error => error.code === 'desktop_required');
  await assert.rejects(webClient.testConnection('nvidia'), error => error.code === 'desktop_required');

  const calls = [];
  const bridge = {
    getAIProviderSettings: async () => ({ ok: true, response: {
      schemaVersion: 1, storage: 'missing', nvidiaModel: NVIDIA_DEFAULT_REMOTE_MODEL, defaultNvidiaModel: NVIDIA_DEFAULT_REMOTE_MODEL,
    } }),
    updateAIProviderSettings: async value => {
      calls.push(['update', value]);
      return { ok: true, response: { schemaVersion: 1, storage: 'ready', nvidiaModel: value, defaultNvidiaModel: NVIDIA_DEFAULT_REMOTE_MODEL } };
    },
    testAIProviderConnection: async provider => {
      calls.push(['test', provider]);
      return { ok: false, error: { code: 'rate_limited', message: 'x' } };
    },
  };
  const client = createAIProviderSettingsClient({ getBridge: () => bridge });
  assert.equal(client.isAvailable(), true);
  assert.equal((await client.getStatus()).nvidiaModel, NVIDIA_DEFAULT_REMOTE_MODEL);
  await assert.rejects(client.updateNvidiaModel('tidak sah'), error => error.code === 'invalid_request');
  assert.equal((await client.updateNvidiaModel('  nvidia/synthetic-model-v4  ')).nvidiaModel, 'nvidia/synthetic-model-v4');
  await assert.rejects(client.testConnection('nvidia'), error => error.code === 'rate_limited');
  assert.deepEqual(calls, [['update', 'nvidia/synthetic-model-v4'], ['test', 'nvidia']]);
});
