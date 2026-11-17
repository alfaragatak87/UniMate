import assert from 'node:assert/strict';
import test from 'node:test';
import { createBinaryFileStore, createMemoryBinaryAdapter } from '../src/services/binaryFileStore.js';
import { OFFICE_ERROR_CODES } from '../shared/office/officeContracts.mjs';
import { OFFICE_MIME_TYPES, VERSION_SOURCES, appendVersion, createVersionEntry } from '../src/services/fileVersions.js';
import { SESSION_ERROR_CODES } from '../src/services/officeSessions.js';
import {
  VERSION_ERROR_CODES,
  OfficeVersionError,
  createVersionFromUpload,
  describeOfficeError,
} from '../src/services/officeVersionActions.js';

// Byte sintetis; bukan dokumen Office sungguhan.
function syntheticZip(marker, label = 'a') {
  const head = [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00];
  const tail = Array.from(`[Content_Types].xml ${marker}document.xml ${label}`, character => character.charCodeAt(0));
  return Uint8Array.from([...head, ...new Array(600).fill(0), ...tail]);
}

function syntheticOle() {
  return Uint8Array.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, ...new Array(512).fill(0)]);
}

function createTrackingStore() {
  const inner = createBinaryFileStore({ adapter: createMemoryBinaryAdapter() });
  const puts = [];
  const removes = [];
  return {
    puts,
    removes,
    get: ref => inner.get(ref),
    put: async file => { const ref = await inner.put(file); puts.push(ref); return ref; },
    remove: async ref => { removes.push(ref); return inner.remove(ref); },
  };
}

async function createDocxItem(store) {
  const originalFile = await store.put(new File(['asli'], 'Tugas Akhir.docx', { type: OFFICE_MIME_TYPES.docx }));
  return { id: 1, title: 'Tugas Akhir', originalFile };
}

test('unggah docx hasil edit menjadi versi 1 dengan sumber upload dan isi utuh', async () => {
  const store = createTrackingStore();
  const item = await createDocxItem(store);
  const bytes = syntheticZip('word/', 'hasil-edit');
  const file = new File([bytes], 'revisi-final.docx', { type: OFFICE_MIME_TYPES.docx });

  const entry = await createVersionFromUpload({ item, file, store, now: () => 1_800_000_000_000 });
  assert.equal(entry.number, 1);
  assert.equal(entry.source, VERSION_SOURCES.UPLOAD);
  assert.equal(entry.basedOn, 'original');
  assert.equal(entry.ref.name, 'Tugas Akhir (versi 1).docx');
  assert.deepEqual(new Uint8Array(await (await store.get(entry.ref)).arrayBuffer()), bytes);
  assert.equal(entry.createdAt, '2027-01-15T08:00:00.000Z');
});

test('nomor versi melanjutkan versi yang sudah ada dan basedOn bisa ditentukan', async () => {
  const store = createTrackingStore();
  let item = await createDocxItem(store);
  const existingRef = await store.put(new File(['v1'], 'Tugas Akhir (versi 1).docx', { type: OFFICE_MIME_TYPES.docx }));
  const first = createVersionEntry({ ref: existingRef, number: 1, source: VERSION_SOURCES.OFFICE });
  item = appendVersion(item, first);

  const file = new File([syntheticZip('word/')], 'lagi.docx', { type: OFFICE_MIME_TYPES.docx });
  const entry = await createVersionFromUpload({ item, file, basedOn: first.id, store });
  assert.equal(entry.number, 2);
  assert.equal(entry.basedOn, first.id);
});

test('format lama .doc diterima untuk item docx dan ekstensi mengikuti berkas yang diunggah', async () => {
  const store = createTrackingStore();
  const item = await createDocxItem(store);
  const file = new File([syntheticOle()], 'versi-lama.doc', { type: OFFICE_MIME_TYPES.doc });

  const entry = await createVersionFromUpload({ item, file, store });
  assert.equal(entry.ref.name, 'Tugas Akhir (versi 1).doc');
  assert.equal(entry.ref.mimeType, OFFICE_MIME_TYPES.doc);
});

test('jenis berbeda, isi palsu, dan item non-Office ditolak tanpa menyimpan biner', async () => {
  const store = createTrackingStore();
  const item = await createDocxItem(store);
  const pdfItem = { id: 2, originalFile: await store.put(new File(['pdf'], 'catatan.pdf', { type: 'application/pdf' })) };
  const putsBefore = store.puts.length;

  const excel = new File([syntheticZip('xl/')], 'rekap.xlsx', { type: OFFICE_MIME_TYPES.xlsx });
  await assert.rejects(
    () => createVersionFromUpload({ item, file: excel, store }),
    error => error instanceof OfficeVersionError && error.code === VERSION_ERROR_CODES.KIND_MISMATCH,
  );

  const fake = new File([Uint8Array.from([0x4D, 0x5A, 0x90, 0x00, 1, 2, 3])], 'palsu.docx', { type: OFFICE_MIME_TYPES.docx });
  await assert.rejects(() => createVersionFromUpload({ item, file: fake, store }), error => error.code === OFFICE_ERROR_CODES.CONTENT_MISMATCH);

  const exe = new File([Uint8Array.from([0x4D, 0x5A, 0x90, 0x00])], 'setup.exe', { type: 'application/octet-stream' });
  await assert.rejects(() => createVersionFromUpload({ item, file: exe, store }), error => error.code === OFFICE_ERROR_CODES.UNSUPPORTED_TYPE);

  await assert.rejects(
    () => createVersionFromUpload({ item: pdfItem, file: new File([syntheticZip('word/')], 'x.docx'), store }),
    error => error.code === VERSION_ERROR_CODES.NOT_OFFICE,
  );

  assert.equal(store.puts.length, putsBefore);
});

test('pesan galat berbahasa Indonesia tanpa detail sistem, dengan cadangan untuk galat asing', () => {
  assert.match(describeOfficeError({ code: OFFICE_ERROR_CODES.OPEN_FAILED }), /aplikasi Office/u);
  assert.match(describeOfficeError({ code: OFFICE_ERROR_CODES.FILE_TOO_LARGE }), /25 MB/u);
  assert.match(describeOfficeError({ code: VERSION_ERROR_CODES.KIND_MISMATCH }), /sama dengan berkas asli/u);
  assert.match(describeOfficeError({ code: SESSION_ERROR_CODES.UNSAVED_CHANGES }), /belum disimpan/u);
  assert.match(describeOfficeError({ code: 'quota_exceeded' }), /penuh/u);
  assert.equal(describeOfficeError(new Error('C:\\Users\\rahasia')), 'Terjadi masalah. Coba lagi.');
  assert.equal(describeOfficeError(null, 'cadangan'), 'cadangan');
  assert.equal(describeOfficeError({ code: 'kode-aneh' }, 'cadangan'), 'cadangan');
  assert.equal(describeOfficeError({ code: 'toString' }, 'cadangan'), 'cadangan');
});
