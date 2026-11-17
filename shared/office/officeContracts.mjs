/*
 * Kontrak dan validasi bersama untuk membuka file Office (Word, Excel, PowerPoint) di aplikasi Office bawaan komputer.
 * Dipakai renderer (gagal lebih awal dengan pesan jelas) dan proses utama Electron (yang menentukan keputusan akhir).
 *
 * Mengapa ketat: shell.openPath menjalankan apa pun yang diberikan kepadanya, termasuk .exe. Karena itu hanya enam
 * ekstensi yang diizinkan, isi berkas harus cocok dengan jenisnya (bukan sekadar namanya), nama berkas dibersihkan,
 * dan renderer tidak pernah menentukan lokasi berkas.
 *
 * Modul ini tidak memakai API Node (mis. Buffer) supaya bisa berjalan di browser maupun Electron.
 */

export const OFFICE_SCHEMA_VERSION = 1;

// Harus sama dengan BINARY_FILE_MAX_BYTES (src/services/binaryFileStore.js); diperiksa di tes.
export const OFFICE_MAX_BYTES = 25 * 1024 * 1024;
export const OFFICE_FILE_STEM_MAX_CHARACTERS = 100;

export const OFFICE_IPC_CHANNELS = Object.freeze({
  OPEN: 'unimate:office:open',
  READ: 'unimate:office:read',
  CLOSE: 'unimate:office:close',
  CHANGED: 'unimate:office:changed',
});

export const OFFICE_ERROR_CODES = Object.freeze({
  INVALID_REQUEST: 'invalid_request',
  UNSUPPORTED_TYPE: 'unsupported_type',
  EMPTY_FILE: 'empty_file',
  FILE_TOO_LARGE: 'file_too_large',
  CONTENT_MISMATCH: 'content_mismatch',
  SESSION_NOT_FOUND: 'session_not_found',
  TOO_MANY_OPEN: 'too_many_open',
  OPEN_FAILED: 'open_failed',
  READ_FAILED: 'read_failed',
  UNAVAILABLE: 'unavailable',
  SENDER_REJECTED: 'ipc_sender_rejected',
});

export const OFFICE_KINDS = Object.freeze({ WORD: 'word', EXCEL: 'excel', POWERPOINT: 'powerpoint' });

export const OFFICE_KIND_LABELS = Object.freeze({
  [OFFICE_KINDS.WORD]: 'Word',
  [OFFICE_KINDS.EXCEL]: 'Excel',
  [OFFICE_KINDS.POWERPOINT]: 'PowerPoint',
});

// container: format lama memakai OLE, format baru memakai ZIP (OOXML). marker = nama folder wajib di dalam ZIP.
export const OFFICE_FORMATS = Object.freeze({
  doc: Object.freeze({ kind: OFFICE_KINDS.WORD, container: 'ole', marker: null }),
  docx: Object.freeze({ kind: OFFICE_KINDS.WORD, container: 'zip', marker: 'word/' }),
  xls: Object.freeze({ kind: OFFICE_KINDS.EXCEL, container: 'ole', marker: null }),
  xlsx: Object.freeze({ kind: OFFICE_KINDS.EXCEL, container: 'zip', marker: 'xl/' }),
  ppt: Object.freeze({ kind: OFFICE_KINDS.POWERPOINT, container: 'ole', marker: null }),
  pptx: Object.freeze({ kind: OFFICE_KINDS.POWERPOINT, container: 'zip', marker: 'ppt/' }),
});

const ZIP_SIGNATURE = Object.freeze([0x50, 0x4B, 0x03, 0x04]);
const OLE_SIGNATURE = Object.freeze([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
// Daftar nama berkas ZIP (central directory) ada di bagian akhir; cukup memindai bagian itu.
const ZIP_TAIL_SCAN_BYTES = 256 * 1024;

const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/iu;
const SESSION_ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value, expected) {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every(key => keys.includes(key));
}

// Karakter kontrol, pemformat tak terlihat, dan pembalik arah teks (dipakai menyamarkan ekstensi) ikut dibuang.
function isUnsafeCodePoint(code) {
  return code <= 0x1F
    || code === 0x7F
    || (code >= 0x200B && code <= 0x200F)
    || (code >= 0x202A && code <= 0x202E)
    || (code >= 0x2060 && code <= 0x2069)
    || code === 0xFEFF;
}

function neutralizeCharacters(text) {
  let result = '';
  for (const character of text) {
    const code = character.codePointAt(0);
    if (isUnsafeCodePoint(code)) continue;
    result += '<>:"|?*'.includes(character) ? '_' : character;
  }
  return result;
}

/*
 * Mengembalikan { stem, extension, fileName } yang aman, atau null bila ekstensi bukan salah satu dari enam yang diizinkan.
 * Ekstensi ganda seperti "tugas.docx.exe" ditolak (ekstensi terakhir yang dinilai); titik di dalam nama dasar diganti
 * "_" supaya "a.exe.docx" tidak tampil menyesatkan.
 */
export function sanitizeOfficeFileName(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 1024) return null;
  const base = name.split(/[\\/]/u).pop() ?? '';
  const cleaned = neutralizeCharacters(base).normalize('NFC').trim();
  const dotIndex = cleaned.lastIndexOf('.');
  if (dotIndex < 0 || dotIndex === cleaned.length - 1) return null;

  const extension = cleaned.slice(dotIndex + 1).toLowerCase();
  if (!Object.hasOwn(OFFICE_FORMATS, extension)) return null;

  let stem = cleaned.slice(0, dotIndex).replace(/\./gu, '_').replace(/[ _]+$/u, '').trim();
  if (stem.length === 0) stem = 'dokumen';
  if (WINDOWS_RESERVED_NAME.test(stem)) stem = `_${stem}`;
  stem = stem.slice(0, OFFICE_FILE_STEM_MAX_CHARACTERS).trimEnd();
  return Object.freeze({ stem, extension, fileName: `${stem}.${extension}` });
}

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (Object.prototype.toString.call(value) === '[object ArrayBuffer]') return new Uint8Array(value);
  return null;
}

function startsWith(bytes, signature) {
  return bytes.length >= signature.length && signature.every((byte, index) => bytes[index] === byte);
}

export function detectOfficeContainer(bytes) {
  if (startsWith(bytes, ZIP_SIGNATURE)) return 'zip';
  if (startsWith(bytes, OLE_SIGNATURE)) return 'ole';
  return null;
}

function containsAscii(bytes, text) {
  const needle = Array.from(text, character => character.charCodeAt(0));
  const last = bytes.length - needle.length;
  for (let start = 0; start <= last; start += 1) {
    let matched = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (bytes[start + offset] !== needle[offset]) { matched = false; break; }
    }
    if (matched) return true;
  }
  return false;
}

function zipTailContains(bytes, marker) {
  return containsAscii(bytes.subarray(Math.max(0, bytes.length - ZIP_TAIL_SCAN_BYTES)), marker);
}

/*
 * Memvalidasi permintaan membuka berkas: { schemaVersion, fileName, bytes }.
 * Hasil: { valid: true, value: { fileName, stem, extension, kind, bytes } } atau { valid: false, code }.
 */
export function parseOfficeOpenRequest(request) {
  const fail = code => Object.freeze({ valid: false, code });
  if (!isPlainObject(request) || !hasExactKeys(request, ['schemaVersion', 'fileName', 'bytes'])) {
    return fail(OFFICE_ERROR_CODES.INVALID_REQUEST);
  }
  if (request.schemaVersion !== OFFICE_SCHEMA_VERSION) return fail(OFFICE_ERROR_CODES.INVALID_REQUEST);

  const name = sanitizeOfficeFileName(request.fileName);
  if (name === null) return fail(OFFICE_ERROR_CODES.UNSUPPORTED_TYPE);

  const bytes = toBytes(request.bytes);
  if (bytes === null) return fail(OFFICE_ERROR_CODES.INVALID_REQUEST);
  if (bytes.length === 0) return fail(OFFICE_ERROR_CODES.EMPTY_FILE);
  if (bytes.length > OFFICE_MAX_BYTES) return fail(OFFICE_ERROR_CODES.FILE_TOO_LARGE);

  const format = OFFICE_FORMATS[name.extension];
  if (detectOfficeContainer(bytes) !== format.container) return fail(OFFICE_ERROR_CODES.CONTENT_MISMATCH);
  if (format.marker !== null && !zipTailContains(bytes, format.marker)) return fail(OFFICE_ERROR_CODES.CONTENT_MISMATCH);

  return Object.freeze({
    valid: true,
    value: Object.freeze({
      fileName: name.fileName,
      stem: name.stem,
      extension: name.extension,
      kind: format.kind,
      bytes,
    }),
  });
}

export function isOfficeSessionId(value) {
  return typeof value === 'string' && SESSION_ID_PATTERN.test(value);
}

// Permintaan baca atau tutup sesi: { schemaVersion, sessionId }.
export function parseOfficeSessionRequest(request) {
  if (!isPlainObject(request) || !hasExactKeys(request, ['schemaVersion', 'sessionId'])) {
    return Object.freeze({ valid: false, code: OFFICE_ERROR_CODES.INVALID_REQUEST });
  }
  if (request.schemaVersion !== OFFICE_SCHEMA_VERSION || !isOfficeSessionId(request.sessionId)) {
    return Object.freeze({ valid: false, code: OFFICE_ERROR_CODES.INVALID_REQUEST });
  }
  return Object.freeze({ valid: true, value: Object.freeze({ sessionId: request.sessionId }) });
}

export function getOfficeKind(fileName) {
  const name = sanitizeOfficeFileName(fileName);
  return name === null ? null : OFFICE_FORMATS[name.extension].kind;
}

export const OFFICE_ERROR_MESSAGES = Object.freeze({
  [OFFICE_ERROR_CODES.INVALID_REQUEST]: 'Permintaan membuka berkas tidak valid.',
  [OFFICE_ERROR_CODES.UNSUPPORTED_TYPE]: 'Jenis berkas tidak didukung. Hanya Word, Excel, dan PowerPoint.',
  [OFFICE_ERROR_CODES.EMPTY_FILE]: 'Berkas kosong.',
  [OFFICE_ERROR_CODES.FILE_TOO_LARGE]: 'Berkas terlalu besar (maksimal 25 MB).',
  [OFFICE_ERROR_CODES.CONTENT_MISMATCH]: 'Isi berkas tidak sesuai dengan jenisnya, jadi tidak dibuka.',
  [OFFICE_ERROR_CODES.SESSION_NOT_FOUND]: 'Sesi berkas tidak ditemukan atau sudah ditutup.',
  [OFFICE_ERROR_CODES.TOO_MANY_OPEN]: 'Terlalu banyak berkas yang sedang dibuka di aplikasi Office. Tutup salah satunya dulu.',
  [OFFICE_ERROR_CODES.OPEN_FAILED]: 'Berkas tidak dapat dibuka di aplikasi Office. Pastikan Word, Excel, atau PowerPoint terpasang.',
  [OFFICE_ERROR_CODES.READ_FAILED]: 'Hasil edit tidak dapat dibaca. Simpan dulu di aplikasi Office lalu coba lagi.',
  [OFFICE_ERROR_CODES.UNAVAILABLE]: 'Fitur ini hanya tersedia di aplikasi desktop UniMate.',
  [OFFICE_ERROR_CODES.SENDER_REJECTED]: 'Pengirim IPC tidak diizinkan.',
});
