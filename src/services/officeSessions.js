import { courseVaultBinaryStore } from './binaryFileStore.js';
import * as defaultOfficeClient from './officeClient.js';
import {
  VERSION_SOURCES,
  createVersionEntry,
  createVersionFile,
  nextVersionNumber,
} from './fileVersions.js';

/*
 * Sesi "berkas sedang dibuka di aplikasi Office". Keadaannya disimpan di memori modul (bukan di komponen) supaya
 * tetap ada saat pengguna berpindah halaman; pemberitahuan "perubahan terdeteksi" bisa muncul di mana pun.
 * Sesi hanya hidup selama aplikasi berjalan: salinan sementaranya dihapus proses utama saat keluar.
 *
 * State sesi: 'open' (dibuka), 'changed' (ada perubahan yang belum disimpan sebagai versi), 'saving', 'error'.
 */

export const SESSION_STATES = Object.freeze({ OPEN: 'open', CHANGED: 'changed', SAVING: 'saving', ERROR: 'error' });

export const SESSION_ERROR_CODES = Object.freeze({
  UNSAVED_CHANGES: 'unsaved_changes',
  SESSION_UNKNOWN: 'session_unknown',
  ITEM_MISSING: 'item_missing',
  BUSY: 'busy',
});

export class OfficeSessionError extends Error {
  constructor(code) {
    super(`Office session error: ${code}`);
    this.name = 'OfficeSessionError';
    this.code = code;
  }
}

const sessions = new Map();
const listeners = new Set();
let snapshot = Object.freeze([]);

function publish() {
  snapshot = Object.freeze([...sessions.values()].map(session => Object.freeze({ ...session })));
  for (const listener of listeners) listener();
}

function updateSession(sessionId, patch) {
  const session = sessions.get(sessionId);
  if (!session) return null;
  sessions.set(sessionId, { ...session, ...patch });
  publish();
  return sessions.get(sessionId);
}

// Untuk useSyncExternalStore: snapshot berganti referensi hanya saat ada perubahan.
export function subscribeOfficeSessions(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getOfficeSessionsSnapshot() {
  return snapshot;
}

export function getSessionsForItem(list, itemId) {
  return list.filter(session => session.itemId === itemId);
}

export function findOfficeSession(sessionId) {
  return sessions.get(sessionId) ?? null;
}

// Hanya untuk pengujian.
export function _resetOfficeSessionsForTesting() {
  sessions.clear();
  publish();
}

function registerSession({ sessionId, itemId, entry, fileName, kind }) {
  sessions.set(sessionId, {
    sessionId,
    itemId,
    entryId: entry.id,
    entryLabel: entry.label,
    fileName,
    kind,
    state: SESSION_STATES.OPEN,
    openedAt: Date.now(),
    changedAt: null,
    changedWhileSaving: false,
    savedCount: 0,
    errorCode: null,
  });
  publish();
  return sessions.get(sessionId);
}

// Dipanggil saat proses utama melaporkan berkas disimpan ulang. Mengembalikan sesi, atau null bila tidak dikenal.
export function markOfficeSessionChanged(sessionId, now = Date.now()) {
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.state === SESSION_STATES.SAVING) return updateSession(sessionId, { changedWhileSaving: true });
  return updateSession(sessionId, { state: SESSION_STATES.CHANGED, changedAt: now, errorCode: null });
}

// Pengguna memilih mengabaikan perubahan terdeteksi (sesi tetap terbuka).
export function dismissOfficeSessionChange(sessionId) {
  const session = sessions.get(sessionId);
  if (!session || session.state !== SESSION_STATES.CHANGED) return session ?? null;
  return updateSession(sessionId, { state: SESSION_STATES.OPEN, changedAt: null });
}

export async function closeOfficeSessionById(sessionId, { client = defaultOfficeClient } = {}) {
  const session = sessions.get(sessionId);
  if (!session) return false;
  sessions.delete(sessionId);
  publish();
  await client.closeOfficeSession(sessionId);
  return true;
}

export async function closeSessionsForItem(itemId, deps = {}) {
  const ids = [...sessions.values()].filter(session => session.itemId === itemId).map(session => session.sessionId);
  for (const id of ids) await closeOfficeSessionById(id, deps);
  return ids.length;
}

/*
 * Membuka satu entri berkas (asli atau versi) di aplikasi Office. Bila entri itu sudah punya sesi: sesi dengan perubahan
 * yang belum disimpan tidak diganti (galat unsaved_changes), selain itu sesi lama ditutup dan dibuka ulang.
 */
export async function openEntryInOffice({ item, entry }, deps = {}) {
  const { store = courseVaultBinaryStore, client = defaultOfficeClient } = deps;
  const existing = [...sessions.values()].find(session => session.itemId === item.id && session.entryId === entry.id);
  if (existing) {
    if (existing.state === SESSION_STATES.CHANGED || existing.state === SESSION_STATES.SAVING) {
      throw new OfficeSessionError(SESSION_ERROR_CODES.UNSAVED_CHANGES);
    }
    await closeOfficeSessionById(existing.sessionId, deps);
  }
  const blob = await store.get(entry.ref);
  const bytes = await client.blobToBytes(blob);
  const opened = await client.openOfficeFileInApp({ fileName: entry.ref.name, bytes });
  return registerSession({ sessionId: opened.sessionId, itemId: item.id, entry, fileName: opened.fileName, kind: opened.kind });
}

/*
 * Menyimpan isi terbaru sesi sebagai versi baru item. commitVersion(itemId, entry) harus menambahkan entri ke item dan
 * mengembalikan true bila item masih ada; bila gagal, biner yang sudah tersimpan dibersihkan lagi.
 */
export async function saveSessionAsVersion({ sessionId, getItem, commitVersion, now = Date.now }, deps = {}) {
  const { store = courseVaultBinaryStore, client = defaultOfficeClient } = deps;
  const session = sessions.get(sessionId);
  if (!session) throw new OfficeSessionError(SESSION_ERROR_CODES.SESSION_UNKNOWN);
  if (session.state === SESSION_STATES.SAVING) throw new OfficeSessionError(SESSION_ERROR_CODES.BUSY);
  const item = getItem(session.itemId);
  if (!item) throw new OfficeSessionError(SESSION_ERROR_CODES.ITEM_MISSING);

  updateSession(sessionId, { state: SESSION_STATES.SAVING, errorCode: null, changedWhileSaving: false });
  let ref = null;
  try {
    const { bytes } = await client.readOfficeSession(sessionId);
    const latestItem = getItem(session.itemId);
    if (!latestItem) throw new OfficeSessionError(SESSION_ERROR_CODES.ITEM_MISSING);
    const number = nextVersionNumber(latestItem);
    ref = await store.put(createVersionFile(bytes, latestItem.originalFile.name, number, now()));
    const entry = createVersionEntry({
      ref,
      number,
      source: VERSION_SOURCES.OFFICE,
      basedOn: session.entryId,
      now: now(),
    });
    if ((await commitVersion(session.itemId, entry)) !== true) throw new OfficeSessionError(SESSION_ERROR_CODES.ITEM_MISSING);

    const current = sessions.get(sessionId);
    updateSession(sessionId, {
      state: current?.changedWhileSaving ? SESSION_STATES.CHANGED : SESSION_STATES.OPEN,
      changedWhileSaving: false,
      changedAt: current?.changedWhileSaving ? now() : null,
      savedCount: (current?.savedCount ?? 0) + 1,
      // Perubahan berikutnya di berkas yang sama berasal dari versi yang baru disimpan.
      entryId: entry.id,
      entryLabel: `Versi ${number}`,
    });
    return entry;
  } catch (error) {
    if (ref !== null) {
      try { await store.remove(ref); } catch { /* sisa biner dilaporkan lewat galat asli */ }
    }
    updateSession(sessionId, { state: SESSION_STATES.ERROR, errorCode: error?.code ?? 'storage_failed', changedWhileSaving: false });
    throw error;
  }
}
