import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import {
  OFFICE_ERROR_CODES,
  OFFICE_IPC_CHANNELS as SHARED_CHANNELS,
  OFFICE_SCHEMA_VERSION,
} from '../shared/office/officeContracts.mjs';

const require = createRequire(import.meta.url);
const { OFFICE_IPC_CHANNELS, registerOfficeHandlers } = require('../electron/ipc/officeHandlers.cjs');
const { OFFICE_IPC_CHANNELS: BRIDGE_CHANNELS, createOfficePreloadBridge } = require('../electron/ipc/officePreloadBridge.cjs');
const { WORKSPACE_DIRECTORY_NAME, createOfficeWorkspace } = require('../electron/office/officeWorkspace.cjs');

const SESSION_ID = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const trustedPolicy = { assertTrusted() {} };
const rejectingPolicy = { assertTrusted() { throw new Error('untrusted'); } };

// Byte sintetis berbentuk docx; bukan dokumen Word sungguhan.
function syntheticDocx(label = 'a') {
  const head = [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00];
  const tail = Array.from(`[Content_Types].xml word/document.xml ${label}`, character => character.charCodeAt(0));
  return Uint8Array.from([...head, ...new Array(600).fill(0), ...tail]);
}

function createIpcMainMock() {
  const handlers = new Map();
  return {
    handle(channel, handler) { handlers.set(channel, handler); },
    removeHandler(channel) { handlers.delete(channel); },
    invoke(channel, ...args) { return handlers.get(channel)({}, ...args); },
    handlers,
  };
}

function createFakeWorkspace(overrides = {}) {
  const calls = [];
  return {
    calls,
    openFile: async value => { calls.push(['open', value]); return { sessionId: SESSION_ID, fileName: value.fileName, kind: value.kind }; },
    readFile: async sessionId => { calls.push(['read', sessionId]); return { fileName: 'tugas.docx', bytes: syntheticDocx('baca') }; },
    closeSession: async sessionId => { calls.push(['close', sessionId]); return { closed: true }; },
    ...overrides,
  };
}

test('nama kanal di handler, bridge, dan kontrak bersama sama persis', () => {
  assert.deepEqual({ ...OFFICE_IPC_CHANNELS }, { ...SHARED_CHANNELS });
  assert.deepEqual({ ...BRIDGE_CHANNELS }, { ...SHARED_CHANNELS });
});

test('buka berkas valid mengembalikan sesi dan meneruskan nilai yang sudah divalidasi', async () => {
  const ipcMain = createIpcMainMock();
  const workspace = createFakeWorkspace();
  registerOfficeHandlers({ ipcMain, senderPolicy: trustedPolicy, workspace });

  const response = await ipcMain.invoke(OFFICE_IPC_CHANNELS.OPEN, {
    schemaVersion: OFFICE_SCHEMA_VERSION,
    fileName: '..\\Tugas Akhir.docx',
    bytes: syntheticDocx(),
  });
  assert.equal(response.ok, true);
  assert.equal(response.response.fileName, 'Tugas Akhir.docx');
  assert.equal(workspace.calls.length, 1);
  assert.equal(workspace.calls[0][1].fileName, 'Tugas Akhir.docx');
  assert.equal(workspace.calls[0][1].kind, 'word');
});

test('permintaan buka yang tidak valid ditolak sebelum folder kerja dipanggil', async () => {
  const ipcMain = createIpcMainMock();
  const workspace = createFakeWorkspace();
  registerOfficeHandlers({ ipcMain, senderPolicy: trustedPolicy, workspace });

  const exe = Uint8Array.from([0x4D, 0x5A, 0x90, 0x00, 1, 2, 3, 4]);
  const cases = [
    [{ schemaVersion: OFFICE_SCHEMA_VERSION, fileName: 'setup.exe', bytes: exe }, OFFICE_ERROR_CODES.UNSUPPORTED_TYPE],
    [{ schemaVersion: OFFICE_SCHEMA_VERSION, fileName: 'tugas.docx', bytes: exe }, OFFICE_ERROR_CODES.CONTENT_MISMATCH],
    [{ schemaVersion: OFFICE_SCHEMA_VERSION, fileName: 'tugas.docx', bytes: syntheticDocx(), path: 'C:\\x' }, OFFICE_ERROR_CODES.INVALID_REQUEST],
    [{ schemaVersion: 99, fileName: 'tugas.docx', bytes: syntheticDocx() }, OFFICE_ERROR_CODES.INVALID_REQUEST],
    [null, OFFICE_ERROR_CODES.INVALID_REQUEST],
    ['teks', OFFICE_ERROR_CODES.INVALID_REQUEST],
  ];
  for (const [request, code] of cases) {
    const response = await ipcMain.invoke(OFFICE_IPC_CHANNELS.OPEN, request);
    assert.equal(response.ok, false);
    assert.equal(response.error.code, code);
  }
  assert.equal(workspace.calls.length, 0);
});

test('baca dan tutup hanya menerima id sesi UUID', async () => {
  const ipcMain = createIpcMainMock();
  const workspace = createFakeWorkspace();
  registerOfficeHandlers({ ipcMain, senderPolicy: trustedPolicy, workspace });

  for (const channel of [OFFICE_IPC_CHANNELS.READ, OFFICE_IPC_CHANNELS.CLOSE]) {
    for (const bad of [
      { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: '..\\..\\Windows' },
      { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: 'C:\\x' },
      { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID, extra: 1 },
      { sessionId: SESSION_ID },
      null,
    ]) {
      const response = await ipcMain.invoke(channel, bad);
      assert.equal(response.ok, false);
      assert.equal(response.error.code, OFFICE_ERROR_CODES.INVALID_REQUEST);
    }
  }
  assert.equal(workspace.calls.length, 0);

  const read = await ipcMain.invoke(OFFICE_IPC_CHANNELS.READ, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID });
  assert.equal(read.ok, true);
  assert.equal(read.response.fileName, 'tugas.docx');
  const closed = await ipcMain.invoke(OFFICE_IPC_CHANNELS.CLOSE, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID });
  assert.deepEqual(closed, { ok: true, response: { closed: true } });
  assert.deepEqual(workspace.calls.map(call => call[0]), ['read', 'close']);
});

test('pengirim yang tidak dipercaya ditolak di semua kanal tanpa menyentuh folder kerja', async () => {
  const ipcMain = createIpcMainMock();
  const workspace = createFakeWorkspace();
  registerOfficeHandlers({ ipcMain, senderPolicy: rejectingPolicy, workspace });

  const requests = {
    [OFFICE_IPC_CHANNELS.OPEN]: { schemaVersion: OFFICE_SCHEMA_VERSION, fileName: 'tugas.docx', bytes: syntheticDocx() },
    [OFFICE_IPC_CHANNELS.READ]: { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID },
    [OFFICE_IPC_CHANNELS.CLOSE]: { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID },
  };
  for (const [channel, request] of Object.entries(requests)) {
    const response = await ipcMain.invoke(channel, request);
    assert.equal(response.ok, false);
    assert.equal(response.error.code, OFFICE_ERROR_CODES.SENDER_REJECTED);
  }
  assert.equal(workspace.calls.length, 0);
});

test('galat dari folder kerja dipetakan ke kode aman tanpa membocorkan path atau pesan sistem', async () => {
  const ipcMain = createIpcMainMock();
  const secret = 'C:\\Users\\rahasia\\AppData\\office-workspace\\x';
  const workspace = createFakeWorkspace({
    openFile: async () => { throw Object.assign(new Error(secret), { code: OFFICE_ERROR_CODES.TOO_MANY_OPEN }); },
    readFile: async () => { throw new Error(secret); },
    closeSession: async () => { throw Object.assign(new Error(secret), { code: 'kode-aneh' }); },
  });
  registerOfficeHandlers({ ipcMain, senderPolicy: trustedPolicy, workspace });

  const open = await ipcMain.invoke(OFFICE_IPC_CHANNELS.OPEN, { schemaVersion: OFFICE_SCHEMA_VERSION, fileName: 'tugas.docx', bytes: syntheticDocx() });
  const read = await ipcMain.invoke(OFFICE_IPC_CHANNELS.READ, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID });
  const close = await ipcMain.invoke(OFFICE_IPC_CHANNELS.CLOSE, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID });

  assert.equal(open.error.code, OFFICE_ERROR_CODES.TOO_MANY_OPEN);
  assert.equal(read.error.code, OFFICE_ERROR_CODES.OPEN_FAILED);
  assert.equal(close.error.code, OFFICE_ERROR_CODES.OPEN_FAILED);
  assert.equal(JSON.stringify([open, read, close]).includes('rahasia'), false);
});

test('dispose melepas ketiga handler dan registrar tidak valid ditolak', () => {
  const ipcMain = createIpcMainMock();
  const registration = registerOfficeHandlers({ ipcMain, senderPolicy: trustedPolicy, workspace: createFakeWorkspace() });
  assert.equal(ipcMain.handlers.size, 3);
  registration.dispose();
  assert.equal(ipcMain.handlers.size, 0);

  assert.throws(() => registerOfficeHandlers({ ipcMain: {}, senderPolicy: trustedPolicy, workspace: createFakeWorkspace() }), TypeError);
  assert.throws(() => registerOfficeHandlers({ ipcMain, senderPolicy: {}, workspace: createFakeWorkspace() }), TypeError);
  assert.throws(() => registerOfficeHandlers({ ipcMain, senderPolicy: trustedPolicy, workspace: {} }), TypeError);
});

test('bridge preload mengirim bentuk permintaan yang tepat dan hanya meneruskan dua string dari event', () => {
  const invoked = [];
  const listeners = new Map();
  const ipcRenderer = {
    invoke: (channel, payload) => { invoked.push([channel, payload]); return Promise.resolve({ ok: true }); },
    on: (channel, listener) => { listeners.set(channel, listener); },
    removeListener: (channel, listener) => { if (listeners.get(channel) === listener) listeners.delete(channel); },
  };
  const bridge = createOfficePreloadBridge({ ipcRenderer });
  const bytes = syntheticDocx();

  bridge.openOfficeFile({ fileName: 'tugas.docx', bytes });
  bridge.readOfficeFile(SESSION_ID);
  bridge.closeOfficeSession(SESSION_ID);
  assert.deepEqual(invoked, [
    [SHARED_CHANNELS.OPEN, { schemaVersion: OFFICE_SCHEMA_VERSION, fileName: 'tugas.docx', bytes }],
    [SHARED_CHANNELS.READ, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID }],
    [SHARED_CHANNELS.CLOSE, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: SESSION_ID }],
  ]);

  const received = [];
  const unsubscribe = bridge.onOfficeFileChanged(info => received.push(info));
  const listener = listeners.get(SHARED_CHANNELS.CHANGED);
  listener({}, { sessionId: SESSION_ID, fileName: 'tugas.docx', path: 'C:\\rahasia' });
  listener({}, { sessionId: 42, fileName: 'x.docx' });
  listener({}, null);
  assert.deepEqual(received, [{ sessionId: SESSION_ID, fileName: 'tugas.docx' }]);

  unsubscribe();
  assert.equal(listeners.has(SHARED_CHANNELS.CHANGED), false);
  assert.equal(typeof bridge.onOfficeFileChanged(null), 'function');
  assert.throws(() => createOfficePreloadBridge({}), TypeError);
});

test('alur lengkap: buka, edit di aplikasi Office, terdeteksi, dibaca, ditutup', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'unimate-office-ipc-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const root = path.join(base, WORKSPACE_DIRECTORY_NAME);

  const opened = [];
  const changes = [];
  const workspace = createOfficeWorkspace({
    rootDirectory: root,
    openPath: async target => { opened.push(target); return ''; },
    onChanged: info => changes.push(info),
    pollIntervalMs: 20,
    stableMs: 80,
    readRetryDelaysMs: [0],
  });
  await workspace.initialize();
  const ipcMain = createIpcMainMock();
  registerOfficeHandlers({ ipcMain, senderPolicy: trustedPolicy, workspace });

  const open = await ipcMain.invoke(OFFICE_IPC_CHANNELS.OPEN, {
    schemaVersion: OFFICE_SCHEMA_VERSION,
    fileName: 'Tugas Kalkulus.docx',
    bytes: syntheticDocx('asli'),
  });
  assert.equal(open.ok, true);
  assert.equal(JSON.stringify(open).includes(base), false);

  const edited = syntheticDocx('diedit-mahasiswa');
  await fs.writeFile(opened[0], edited);
  await fs.utimes(opened[0], 1_950_000_000, 1_950_000_000);
  const deadline = Date.now() + 3000;
  while (changes.length === 0 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(changes, [{ sessionId: open.response.sessionId, fileName: 'Tugas Kalkulus.docx' }]);

  const read = await ipcMain.invoke(OFFICE_IPC_CHANNELS.READ, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: open.response.sessionId });
  assert.equal(read.ok, true);
  assert.deepEqual(read.response.bytes, edited);

  const closed = await ipcMain.invoke(OFFICE_IPC_CHANNELS.CLOSE, { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: open.response.sessionId });
  assert.equal(closed.ok, true);
  assert.deepEqual(await fs.readdir(root), []);
  await workspace.dispose();
});

test('main dan preload memasang folder kerja, handler, dan bridge dengan benar', async () => {
  const [main, preload] = await Promise.all([
    fs.readFile(new URL('../electron/main.cjs', import.meta.url), 'utf8'),
    fs.readFile(new URL('../electron/preload.cjs', import.meta.url), 'utf8'),
  ]);
  assert.match(main, /registerOfficeHandlers\(\{\s*ipcMain,\s*senderPolicy,\s*workspace: officeWorkspace/u);
  assert.match(main, /openPath: target => shell\.openPath\(target\)/u);
  assert.match(main, /app\.getPath\('userData'\), WORKSPACE_DIRECTORY_NAME/u);
  assert.match(main, /void officeWorkspace\?\.dispose\(\)/u);
  assert.match(main, /mainWindow\.webContents\.send\(OFFICE_IPC_CHANNELS\.CHANGED, \{ sessionId: info\.sessionId, fileName: info\.fileName \}\)/u);
  assert.match(preload, /createOfficePreloadBridge\(\{ ipcRenderer \}\)/u);
  assert.match(preload, /\.\.\.officeBridge/u);
  // Renderer tidak boleh mengirim path atau perintah ke shell.
  assert.equal(/shell\.(openExternal|showItemInFolder|trashItem)/u.test(main), false);
});
