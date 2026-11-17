import {
  OFFICE_ERROR_CODES,
  OFFICE_ERROR_MESSAGES,
  OFFICE_SCHEMA_VERSION,
  parseOfficeOpenRequest,
} from '../../shared/office/officeContracts.mjs';

/*
 * Klien renderer untuk membuka berkas Office di aplikasi bawaan komputer lewat jembatan Electron (window.electronAPI).
 * Di Web/PWA jembatan itu tidak ada: pemanggil memakai isOfficeBridgeAvailable() untuk menampilkan cadangan (unduh/unggah).
 * Validasi dasar dilakukan di sini agar pesan galat cepat; proses utama tetap memvalidasi ulang dan menentukan hasil akhir.
 */

export class OfficeClientError extends Error {
  constructor(code) {
    const safeCode = Object.hasOwn(OFFICE_ERROR_MESSAGES, code) ? code : OFFICE_ERROR_CODES.OPEN_FAILED;
    super(OFFICE_ERROR_MESSAGES[safeCode]);
    this.name = 'OfficeClientError';
    this.code = safeCode;
  }
}

const BRIDGE_METHODS = Object.freeze(['openOfficeFile', 'readOfficeFile', 'closeOfficeSession', 'onOfficeFileChanged']);

export function getOfficeBridge(source = globalThis.window?.electronAPI) {
  if (!source) return null;
  return BRIDGE_METHODS.every(method => typeof source[method] === 'function') ? source : null;
}

export function isOfficeBridgeAvailable(source) {
  return getOfficeBridge(source) !== null;
}

function unwrap(envelope) {
  if (envelope?.ok === true) return envelope.response;
  throw new OfficeClientError(envelope?.error?.code);
}

export async function blobToBytes(blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

// Membuka salinan berkas di aplikasi Office. Mengembalikan { sessionId, fileName, kind }.
export async function openOfficeFileInApp({ fileName, bytes }, { bridge = getOfficeBridge() } = {}) {
  if (bridge === null) throw new OfficeClientError(OFFICE_ERROR_CODES.UNAVAILABLE);
  const parsed = parseOfficeOpenRequest({ schemaVersion: OFFICE_SCHEMA_VERSION, fileName, bytes });
  if (!parsed.valid) throw new OfficeClientError(parsed.code);
  try {
    return unwrap(await bridge.openOfficeFile({ fileName: parsed.value.fileName, bytes: parsed.value.bytes }));
  } catch (error) {
    if (error instanceof OfficeClientError) throw error;
    throw new OfficeClientError(OFFICE_ERROR_CODES.OPEN_FAILED);
  }
}

// Membaca isi terbaru berkas sesi. Mengembalikan { fileName, bytes: Uint8Array }.
export async function readOfficeSession(sessionId, { bridge = getOfficeBridge() } = {}) {
  if (bridge === null) throw new OfficeClientError(OFFICE_ERROR_CODES.UNAVAILABLE);
  let response;
  try {
    response = unwrap(await bridge.readOfficeFile(sessionId));
  } catch (error) {
    if (error instanceof OfficeClientError) throw error;
    throw new OfficeClientError(OFFICE_ERROR_CODES.READ_FAILED);
  }
  const bytes = response?.bytes instanceof Uint8Array ? response.bytes : new Uint8Array(response?.bytes ?? []);
  if (typeof response?.fileName !== 'string' || bytes.length === 0) throw new OfficeClientError(OFFICE_ERROR_CODES.READ_FAILED);
  return Object.freeze({ fileName: response.fileName, bytes });
}

export async function closeOfficeSession(sessionId, { bridge = getOfficeBridge() } = {}) {
  if (bridge === null) return false;
  try {
    unwrap(await bridge.closeOfficeSession(sessionId));
    return true;
  } catch {
    return false;
  }
}

// Berlangganan pemberitahuan "berkas disimpan ulang". Mengembalikan fungsi berhenti berlangganan.
export function subscribeOfficeChanges(callback, { bridge = getOfficeBridge() } = {}) {
  if (bridge === null || typeof callback !== 'function') return () => {};
  const unsubscribe = bridge.onOfficeFileChanged(callback);
  return typeof unsubscribe === 'function' ? unsubscribe : () => {};
}
