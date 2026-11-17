import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICE_ERROR_CODES } from '../shared/office/officeContracts.mjs';
import {
  OfficeClientError,
  blobToBytes,
  closeOfficeSession,
  getOfficeBridge,
  isOfficeBridgeAvailable,
  openOfficeFileInApp,
  readOfficeSession,
  subscribeOfficeChanges,
} from '../src/services/officeClient.js';

const SESSION_ID = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';

// Byte sintetis berbentuk docx; bukan dokumen Word sungguhan.
function syntheticDocx() {
  const head = [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00];
  const tail = Array.from('[Content_Types].xml word/document.xml', character => character.charCodeAt(0));
  return Uint8Array.from([...head, ...new Array(600).fill(0), ...tail]);
}

function createBridge(overrides = {}) {
  const calls = [];
  const bridge = {
    openOfficeFile: async request => { calls.push(['open', request]); return { ok: true, response: { sessionId: SESSION_ID, fileName: request.fileName, kind: 'word' } }; },
    readOfficeFile: async sessionId => { calls.push(['read', sessionId]); return { ok: true, response: { fileName: 'tugas.docx', bytes: syntheticDocx() } }; },
    closeOfficeSession: async sessionId => { calls.push(['close', sessionId]); return { ok: true, response: { closed: true } }; },
    onOfficeFileChanged: callback => { calls.push(['subscribe', typeof callback]); return () => calls.push(['unsubscribe']); },
    ...overrides,
  };
  return { bridge, calls };
}

test('jembatan hanya dianggap tersedia bila keempat fungsi ada', () => {
  const { bridge } = createBridge();
  assert.equal(isOfficeBridgeAvailable(bridge), true);
  assert.equal(getOfficeBridge(bridge), bridge);

  for (const missing of ['openOfficeFile', 'readOfficeFile', 'closeOfficeSession', 'onOfficeFileChanged']) {
    assert.equal(isOfficeBridgeAvailable({ ...bridge, [missing]: undefined }), false, missing);
  }
  assert.equal(isOfficeBridgeAvailable(undefined), false);
  assert.equal(isOfficeBridgeAvailable({}), false);
  assert.equal(getOfficeBridge(null), null);
});

test('tanpa jembatan (Web/PWA) semua operasi gagal dengan galat unavailable atau no-op', async () => {
  await assert.rejects(
    () => openOfficeFileInApp({ fileName: 'tugas.docx', bytes: syntheticDocx() }, { bridge: null }),
    error => error instanceof OfficeClientError && error.code === OFFICE_ERROR_CODES.UNAVAILABLE,
  );
  await assert.rejects(() => readOfficeSession(SESSION_ID, { bridge: null }), error => error.code === OFFICE_ERROR_CODES.UNAVAILABLE);
  assert.equal(await closeOfficeSession(SESSION_ID, { bridge: null }), false);
  const unsubscribe = subscribeOfficeChanges(() => {}, { bridge: null });
  assert.equal(typeof unsubscribe, 'function');
  unsubscribe();
});

test('membuka berkas mengirim nama yang sudah dibersihkan dan mengembalikan sesi', async () => {
  const { bridge, calls } = createBridge();
  const bytes = syntheticDocx();
  const session = await openOfficeFileInApp({ fileName: '..\\Tugas Akhir.docx', bytes }, { bridge });

  assert.deepEqual({ ...session }, { sessionId: SESSION_ID, fileName: 'Tugas Akhir.docx', kind: 'word' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].fileName, 'Tugas Akhir.docx');
  assert.deepEqual(calls[0][1].bytes, bytes);
});

test('berkas tidak valid ditolak di renderer tanpa menghubungi proses utama', async () => {
  const { bridge, calls } = createBridge();
  const exe = Uint8Array.from([0x4D, 0x5A, 0x90, 0x00, 1, 2, 3, 4]);

  await assert.rejects(() => openOfficeFileInApp({ fileName: 'setup.exe', bytes: exe }, { bridge }), error => error.code === OFFICE_ERROR_CODES.UNSUPPORTED_TYPE);
  await assert.rejects(() => openOfficeFileInApp({ fileName: 'tugas.docx', bytes: exe }, { bridge }), error => error.code === OFFICE_ERROR_CODES.CONTENT_MISMATCH);
  await assert.rejects(() => openOfficeFileInApp({ fileName: 'tugas.docx', bytes: new Uint8Array(0) }, { bridge }), error => error.code === OFFICE_ERROR_CODES.EMPTY_FILE);
  assert.equal(calls.length, 0);
});

test('galat dari proses utama diteruskan sebagai kode aman dengan pesan berbahasa Indonesia', async () => {
  const { bridge } = createBridge({
    openOfficeFile: async () => ({ ok: false, error: { code: OFFICE_ERROR_CODES.OPEN_FAILED, message: 'x' } }),
    readOfficeFile: async () => ({ ok: false, error: { code: OFFICE_ERROR_CODES.SESSION_NOT_FOUND, message: 'x' } }),
  });
  await assert.rejects(
    () => openOfficeFileInApp({ fileName: 'tugas.docx', bytes: syntheticDocx() }, { bridge }),
    error => error.code === OFFICE_ERROR_CODES.OPEN_FAILED && /aplikasi Office/u.test(error.message),
  );
  await assert.rejects(() => readOfficeSession(SESSION_ID, { bridge }), error => error.code === OFFICE_ERROR_CODES.SESSION_NOT_FOUND);
});

test('jembatan yang melempar galat mentah dipetakan tanpa membocorkan pesannya', async () => {
  const { bridge } = createBridge({
    openOfficeFile: async () => { throw new Error('C:\\Users\\rahasia'); },
    readOfficeFile: async () => { throw new Error('C:\\Users\\rahasia'); },
  });
  const openError = await openOfficeFileInApp({ fileName: 'tugas.docx', bytes: syntheticDocx() }, { bridge }).catch(error => error);
  const readError = await readOfficeSession(SESSION_ID, { bridge }).catch(error => error);
  assert.equal(openError.code, OFFICE_ERROR_CODES.OPEN_FAILED);
  assert.equal(readError.code, OFFICE_ERROR_CODES.READ_FAILED);
  assert.equal(`${openError.message}${readError.message}`.includes('rahasia'), false);
});

test('membaca sesi mengembalikan byte atau gagal bila isinya kosong atau bentuknya salah', async () => {
  const { bridge } = createBridge();
  const result = await readOfficeSession(SESSION_ID, { bridge });
  assert.equal(result.fileName, 'tugas.docx');
  assert.equal(result.bytes instanceof Uint8Array, true);

  for (const response of [{ fileName: 'x.docx', bytes: new Uint8Array(0) }, { bytes: syntheticDocx() }, null]) {
    const empty = createBridge({ readOfficeFile: async () => ({ ok: true, response }) }).bridge;
    await assert.rejects(() => readOfficeSession(SESSION_ID, { bridge: empty }), error => error.code === OFFICE_ERROR_CODES.READ_FAILED);
  }
});

test('menutup sesi mengembalikan true bila berhasil dan false bila gagal tanpa melempar', async () => {
  const { bridge } = createBridge();
  assert.equal(await closeOfficeSession(SESSION_ID, { bridge }), true);
  const failing = createBridge({ closeOfficeSession: async () => { throw new Error('x'); } }).bridge;
  assert.equal(await closeOfficeSession(SESSION_ID, { bridge: failing }), false);
  const rejected = createBridge({ closeOfficeSession: async () => ({ ok: false, error: { code: 'session_not_found' } }) }).bridge;
  assert.equal(await closeOfficeSession(SESSION_ID, { bridge: rejected }), false);
});

test('berlangganan perubahan meneruskan callback dan mengembalikan fungsi berhenti', () => {
  const { bridge, calls } = createBridge();
  const unsubscribe = subscribeOfficeChanges(() => {}, { bridge });
  assert.deepEqual(calls[0], ['subscribe', 'function']);
  unsubscribe();
  assert.deepEqual(calls[1], ['unsubscribe']);

  const noop = subscribeOfficeChanges('bukan fungsi', { bridge });
  noop();
  assert.equal(calls.length, 2);
});

test('blobToBytes membaca isi Blob menjadi Uint8Array', async () => {
  const bytes = await blobToBytes(new Blob([Uint8Array.from([1, 2, 3])]));
  assert.deepEqual(bytes, Uint8Array.from([1, 2, 3]));
});
