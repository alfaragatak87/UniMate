import {
  OFFICE_ERROR_CODES,
  OFFICE_ERROR_MESSAGES,
  OFFICE_SCHEMA_VERSION,
  parseOfficeOpenRequest,
} from '../../shared/office/officeContracts.mjs';
import { courseVaultBinaryStore } from './binaryFileStore.js';
import { blobToBytes } from './officeClient.js';
import { SESSION_ERROR_CODES } from './officeSessions.js';
import {
  ORIGINAL_ENTRY_ID,
  VERSION_SOURCES,
  createVersionEntry,
  createVersionFile,
  getItemOfficeInfo,
  getOfficeInfo,
  nextVersionNumber,
} from './fileVersions.js';

/*
 * Aksi versi yang tidak butuh Electron: unggah hasil edit sebagai versi baru (satu-satunya jalan di Web/PWA), dan
 * penerjemah galat menjadi pesan bahasa Indonesia. Biner disimpan lewat courseVaultBinaryStore yang sudah ada.
 */

export const VERSION_ERROR_CODES = Object.freeze({
  NOT_OFFICE: 'not_office',
  KIND_MISMATCH: 'kind_mismatch',
});

export class OfficeVersionError extends Error {
  constructor(code) {
    super(`Office version error: ${code}`);
    this.name = 'OfficeVersionError';
    this.code = code;
  }
}

const EXTRA_MESSAGES = Object.freeze({
  [VERSION_ERROR_CODES.NOT_OFFICE]: 'Item ini bukan berkas Word, Excel, atau PowerPoint.',
  [VERSION_ERROR_CODES.KIND_MISMATCH]: 'Jenis berkas hasil edit harus sama dengan berkas asli (Word dengan Word, Excel dengan Excel, PowerPoint dengan PowerPoint).',
  [SESSION_ERROR_CODES.UNSAVED_CHANGES]: 'Ada perubahan yang belum disimpan. Simpan sebagai versi baru atau abaikan dulu.',
  [SESSION_ERROR_CODES.ITEM_MISSING]: 'Item untuk berkas ini sudah dihapus.',
  [SESSION_ERROR_CODES.SESSION_UNKNOWN]: 'Sesi berkas tidak ditemukan.',
  [SESSION_ERROR_CODES.BUSY]: 'Versi baru sedang disimpan. Tunggu sebentar.',
  quota_exceeded: 'Penyimpanan lokal penuh. Hapus berkas atau versi lama dulu.',
  file_not_found: 'Berkas tidak ditemukan di penyimpanan lokal.',
  corrupt_record: 'Berkas di penyimpanan lokal rusak.',
  unsupported_type: OFFICE_ERROR_MESSAGES[OFFICE_ERROR_CODES.UNSUPPORTED_TYPE],
  mime_mismatch: 'Jenis berkas tidak sesuai dengan ekstensinya.',
});

// Pesan untuk pengguna dari galat apa pun (tanpa path atau detail sistem).
export function describeOfficeError(error, fallback = 'Terjadi masalah. Coba lagi.') {
  const code = error?.code;
  if (typeof code === 'string') {
    if (Object.hasOwn(EXTRA_MESSAGES, code)) return EXTRA_MESSAGES[code];
    if (Object.hasOwn(OFFICE_ERROR_MESSAGES, code)) return OFFICE_ERROR_MESSAGES[code];
  }
  return fallback;
}

/*
 * Menyimpan file hasil edit yang diunggah pengguna sebagai versi baru. Isi divalidasi ketat (harus benar-benar berkas
 * Office) dan jenisnya harus sama dengan berkas asli. Mengembalikan entri versi; pemanggil menambahkannya ke item dan
 * bila gagal wajib memanggil store.remove(entry.ref).
 */
export async function createVersionFromUpload({ item, file, basedOn = ORIGINAL_ENTRY_ID, store = courseVaultBinaryStore, now = Date.now }) {
  const originalInfo = getItemOfficeInfo(item);
  if (originalInfo === null) throw new OfficeVersionError(VERSION_ERROR_CODES.NOT_OFFICE);

  const bytes = await blobToBytes(file);
  const parsed = parseOfficeOpenRequest({ schemaVersion: OFFICE_SCHEMA_VERSION, fileName: file?.name, bytes });
  if (!parsed.valid) throw Object.assign(new Error('rejected'), { code: parsed.code });
  const uploadedInfo = getOfficeInfo(parsed.value.fileName);
  if (uploadedInfo.kind !== originalInfo.kind) throw new OfficeVersionError(VERSION_ERROR_CODES.KIND_MISMATCH);

  const number = nextVersionNumber(item);
  // Nama versi berasal dari nama berkas asli (dengan ekstensi berkas yang diunggah, mis. .doc menjadi .docx).
  const baseName = item.originalFile.name.replace(/\.[^.]+$/u, `.${uploadedInfo.extension}`);
  const ref = await store.put(createVersionFile(bytes, baseName, number, now()));
  try {
    return createVersionEntry({ ref, number, source: VERSION_SOURCES.UPLOAD, basedOn, now: now() });
  } catch (error) {
    try { await store.remove(ref); } catch { /* biner yatim dilaporkan lewat galat asli */ }
    throw error;
  }
}
