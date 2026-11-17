import assert from 'node:assert/strict';
import test from 'node:test';
import { BINARY_FILE_MAX_BYTES } from '../src/services/binaryFileStore.js';
import {
  OFFICE_ERROR_CODES,
  OFFICE_FILE_STEM_MAX_CHARACTERS,
  OFFICE_MAX_BYTES,
  OFFICE_SCHEMA_VERSION,
  detectOfficeContainer,
  getOfficeKind,
  isOfficeSessionId,
  parseOfficeOpenRequest,
  parseOfficeSessionRequest,
  sanitizeOfficeFileName,
} from '../shared/office/officeContracts.mjs';

// Byte sintetis: tanda pembuka format + penanda nama folder di ekor ZIP; bukan berkas Office sungguhan.
function syntheticZip(marker) {
  const head = Uint8Array.from([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00]);
  const tail = Uint8Array.from(Array.from(`[Content_Types].xml ${marker}document.xml`, character => character.charCodeAt(0)));
  const padding = new Uint8Array(1024);
  const bytes = new Uint8Array(head.length + padding.length + tail.length);
  bytes.set(head, 0);
  bytes.set(tail, head.length + padding.length);
  return bytes;
}

function syntheticOle() {
  return Uint8Array.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, ...new Array(512).fill(0)]);
}

function openRequest(fileName, bytes, overrides = {}) {
  return { schemaVersion: OFFICE_SCHEMA_VERSION, fileName, bytes, ...overrides };
}

test('batas ukuran sama dengan batas penyimpanan biner aplikasi', () => {
  assert.equal(OFFICE_MAX_BYTES, BINARY_FILE_MAX_BYTES);
});

test('nama berkas valid dinormalkan dan dikenali jenisnya', () => {
  assert.deepEqual({ ...sanitizeOfficeFileName('Tugas Akhir.DOCX') }, { stem: 'Tugas Akhir', extension: 'docx', fileName: 'Tugas Akhir.docx' });
  assert.equal(getOfficeKind('rekap.xlsx'), 'excel');
  assert.equal(getOfficeKind('slide.PPT'), 'powerpoint');
  assert.equal(getOfficeKind('surat.doc'), 'word');
  assert.equal(getOfficeKind('foto.png'), null);
});

test('jalur direktori dan path traversal dibuang dari nama', () => {
  assert.equal(sanitizeOfficeFileName('..\\..\\Windows\\tugas.docx').fileName, 'tugas.docx');
  assert.equal(sanitizeOfficeFileName('../../etc/tugas.docx').fileName, 'tugas.docx');
  assert.equal(sanitizeOfficeFileName('C:\\Users\\a\\tugas.docx').fileName, 'tugas.docx');
});

test('ekstensi berbahaya, ganda, atau tidak ada ditolak', () => {
  for (const name of ['setup.exe', 'tugas.docx.exe', 'tugas.docm', 'makro.xlsm', 'x.bat', 'x.lnk', 'x.ps1', 'x.js', 'tanpa-ekstensi', 'berakhir.titik.', '', '.docx.exe']) {
    assert.equal(sanitizeOfficeFileName(name), null, name);
  }
  for (const bad of [null, undefined, 42, {}, [], `${'x'.repeat(2000)}.docx`]) {
    assert.equal(sanitizeOfficeFileName(bad), null);
  }
});

test('titik di nama dasar, nama perangkat Windows, dan karakter terlarang dinetralkan', () => {
  assert.equal(sanitizeOfficeFileName('a.exe.docx').fileName, 'a_exe.docx');
  assert.equal(sanitizeOfficeFileName('CON.docx').fileName, '_CON.docx');
  assert.equal(sanitizeOfficeFileName('nul.xlsx').fileName, '_nul.xlsx');
  assert.equal(sanitizeOfficeFileName('com1.pptx').fileName, '_com1.pptx');
  assert.equal(sanitizeOfficeFileName('laporan<>:"|?*.docx').fileName, 'laporan.docx');
  assert.equal(sanitizeOfficeFileName('bab<1>akhir.docx').fileName, 'bab_1_akhir.docx');
  assert.equal(sanitizeOfficeFileName('.docx').fileName, 'dokumen.docx');
});

test('karakter kontrol dan pembalik arah teks dibuang agar ekstensi tidak tersamar', () => {
  const rtlTrick = 'tugas\u202Egpj.docx';
  const result = sanitizeOfficeFileName(rtlTrick);
  assert.equal(result.extension, 'docx');
  assert.equal(/[\u202A-\u202E\u2066-\u2069\u200B-\u200F\uFEFF]/u.test(result.fileName), false);
  assert.equal(sanitizeOfficeFileName('a\u0000b\u0007.docx').fileName, 'ab.docx');
});

test('nama dasar dipotong dan tidak berakhir spasi atau titik', () => {
  // Nama lebih dari 1.024 karakter ditolak (diuji di atas); yang lebih pendek dipotong ke batas nama dasar.
  const cut = sanitizeOfficeFileName(`${'a'.repeat(300)}.docx`);
  assert.equal(cut.stem.length, OFFICE_FILE_STEM_MAX_CHARACTERS);
  assert.equal(cut.fileName.endsWith('.docx'), true);
  assert.equal(sanitizeOfficeFileName('judul   .docx').fileName, 'judul.docx');
});

test('tanda pembuka isi berkas dikenali sebagai ZIP atau OLE', () => {
  assert.equal(detectOfficeContainer(syntheticZip('word/')), 'zip');
  assert.equal(detectOfficeContainer(syntheticOle()), 'ole');
  assert.equal(detectOfficeContainer(Uint8Array.from([0x4D, 0x5A, 0x90, 0x00])), null);
  assert.equal(detectOfficeContainer(new Uint8Array(0)), null);
});

test('permintaan valid untuk docx, xlsx, pptx, dan format lama diterima', () => {
  const cases = [
    ['tugas.docx', syntheticZip('word/'), 'word'],
    ['rekap.xlsx', syntheticZip('xl/'), 'excel'],
    ['slide.pptx', syntheticZip('ppt/'), 'powerpoint'],
    ['surat.doc', syntheticOle(), 'word'],
    ['nilai.xls', syntheticOle(), 'excel'],
    ['paparan.ppt', syntheticOle(), 'powerpoint'],
  ];
  for (const [name, bytes, kind] of cases) {
    const result = parseOfficeOpenRequest(openRequest(name, bytes));
    assert.equal(result.valid, true, name);
    assert.equal(result.value.kind, kind);
    assert.equal(result.value.fileName, name);
  }
});

test('ArrayBuffer juga diterima sebagai isi berkas', () => {
  const zip = syntheticZip('word/');
  const result = parseOfficeOpenRequest(openRequest('tugas.docx', zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength)));
  assert.equal(result.valid, true);
});

test('isi yang tidak cocok dengan nama ditolak (menyamar jadi docx)', () => {
  const exeBytes = Uint8Array.from([0x4D, 0x5A, 0x90, 0x00, ...new Array(300).fill(1)]);
  const scriptBytes = Uint8Array.from(Array.from('@echo off\r\ndel /q *.*', character => character.charCodeAt(0)));

  const cases = [
    ['tugas.docx', exeBytes],
    ['tugas.docx', scriptBytes],
    ['tugas.docx', syntheticOle()],
    ['surat.doc', syntheticZip('word/')],
    ['tugas.docx', syntheticZip('xl/')],
    ['rekap.xlsx', syntheticZip('word/')],
    ['slide.pptx', syntheticZip('xl/')],
  ];
  for (const [name, bytes] of cases) {
    const result = parseOfficeOpenRequest(openRequest(name, bytes));
    assert.equal(result.valid, false, name);
    assert.equal(result.code, OFFICE_ERROR_CODES.CONTENT_MISMATCH, name);
  }
});

test('ekstensi tidak diizinkan ditolak sebelum isi diperiksa', () => {
  const result = parseOfficeOpenRequest(openRequest('setup.exe', Uint8Array.from([0x4D, 0x5A, 1, 2])));
  assert.equal(result.valid, false);
  assert.equal(result.code, OFFICE_ERROR_CODES.UNSUPPORTED_TYPE);
});

test('ukuran kosong dan terlalu besar ditolak dengan kode terpisah', () => {
  assert.equal(parseOfficeOpenRequest(openRequest('tugas.docx', new Uint8Array(0))).code, OFFICE_ERROR_CODES.EMPTY_FILE);

  const oversized = new Uint8Array(OFFICE_MAX_BYTES + 1);
  oversized.set([0x50, 0x4B, 0x03, 0x04]);
  assert.equal(parseOfficeOpenRequest(openRequest('tugas.docx', oversized)).code, OFFICE_ERROR_CODES.FILE_TOO_LARGE);
});

test('bentuk permintaan harus tepat: kunci ekstra, versi salah, dan isi bukan byte ditolak', () => {
  const zip = syntheticZip('word/');
  const invalid = [
    null,
    [],
    'teks',
    { schemaVersion: OFFICE_SCHEMA_VERSION, fileName: 'a.docx' },
    openRequest('tugas.docx', zip, { path: 'C:\\Windows\\x.docx' }),
    openRequest('tugas.docx', zip, { schemaVersion: 2 }),
    openRequest('tugas.docx', 'bukan byte'),
    openRequest('tugas.docx', [80, 75, 3, 4]),
    openRequest('tugas.docx', null),
  ];
  for (const request of invalid) {
    const result = parseOfficeOpenRequest(request);
    assert.equal(result.valid, false);
    assert.equal(result.code, OFFICE_ERROR_CODES.INVALID_REQUEST);
  }
});

test('id sesi harus UUID huruf kecil dan permintaan sesi sangat ketat', () => {
  const id = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
  assert.equal(isOfficeSessionId(id), true);
  for (const bad of ['', '../x', `${id}/..`, id.toUpperCase(), id.slice(1), null, 42, 'C:\\x']) {
    assert.equal(isOfficeSessionId(bad), false, String(bad));
  }

  assert.equal(parseOfficeSessionRequest({ schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: id }).valid, true);
  for (const request of [
    null,
    {},
    { schemaVersion: OFFICE_SCHEMA_VERSION },
    { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: '../etc' },
    { schemaVersion: OFFICE_SCHEMA_VERSION, sessionId: id, path: 'x' },
    { schemaVersion: 9, sessionId: id },
  ]) {
    assert.equal(parseOfficeSessionRequest(request).valid, false);
  }
});
