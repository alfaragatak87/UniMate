/*
 * Persetujuan kebijakan privasi awal. Dipanggil oleh App.jsx (gerbang), Settings.jsx (kategori Privasi),
 * dan AIModelSelector.jsx (persetujuan Free Tier awal). Yang disimpan hanya versi kebijakan dan waktu
 * persetujuan; tidak ada data akademik. Berkas ini hanya mencatat persetujuan umum: izin per berkas atau
 * dokumen untuk AI tetap diminta terpisah di tempat berkas itu dipilih.
 */
// Versi 2: menambah penjelasan salinan sementara berkas Office di folder kerja UniMate.
// Versi 3: menjelaskan penghapusan yang tertunda selama Office masih memegang berkas.
export const PRIVACY_POLICY_VERSION = 3;
export const PRIVACY_CONSENT_STORAGE_KEY = 'unimate_privacy_consent';
export const PRIVACY_CONSENT_EVENT = 'unimate:privacy-consent-changed';

// Cadangan di memori bila localStorage tidak dapat ditulis (mis. jendela privat); hilang saat aplikasi ditutup.
let memoryRecord = null;

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isValidRecord(value) {
  return Boolean(value)
    && typeof value === 'object'
    && Number.isInteger(value.version)
    && value.version > 0
    && typeof value.acceptedAt === 'string'
    && !Number.isNaN(Date.parse(value.acceptedAt));
}

function notifyChange() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(PRIVACY_CONSENT_EVENT));
  }
}

export function readPrivacyConsent(storage) {
  const target = resolveStorage(storage);
  if (target) {
    try {
      const raw = target.getItem(PRIVACY_CONSENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidRecord(parsed)) return Object.freeze({ version: parsed.version, acceptedAt: parsed.acceptedAt });
      }
    } catch {
      // Data rusak atau penyimpanan tidak terbaca: dianggap belum menyetujui.
    }
  }
  return isValidRecord(memoryRecord) ? Object.freeze({ ...memoryRecord }) : null;
}

export function hasCurrentPrivacyConsent(storage) {
  const record = readPrivacyConsent(storage);
  return record !== null && record.version >= PRIVACY_POLICY_VERSION;
}

export function acceptPrivacyPolicy(storage, now = new Date()) {
  const record = { version: PRIVACY_POLICY_VERSION, acceptedAt: now.toISOString() };
  const target = resolveStorage(storage);
  let stored = false;
  if (target) {
    try {
      target.setItem(PRIVACY_CONSENT_STORAGE_KEY, JSON.stringify(record));
      stored = true;
    } catch {
      stored = false;
    }
  }
  memoryRecord = stored ? null : record;
  notifyChange();
  return Object.freeze({ ...record, persisted: stored });
}

export function revokePrivacyConsent(storage) {
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.removeItem(PRIVACY_CONSENT_STORAGE_KEY);
    } catch {
      // Tidak dapat menghapus: catatan di memori tetap dihapus di bawah.
    }
  }
  memoryRecord = null;
  notifyChange();
}
