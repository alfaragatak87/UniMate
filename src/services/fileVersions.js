import {
  OFFICE_FORMATS,
  OFFICE_KIND_LABELS,
  sanitizeOfficeFileName,
} from '../../shared/office/officeContracts.mjs';
import { isBinaryFileReference } from './binaryFileStore.js';

/*
 * Model versi untuk berkas Office di Tasks & Files. Berkas asli (item.originalFile) tidak pernah diubah; hasil edit
 * disimpan sebagai entri tambahan di item.versions:
 *   { id, number, ref, createdAt (ISO 8601), source: 'office' | 'upload', basedOn: 'original' | <id versi> }
 * Data lama (tanpa versions) tetap terbaca: item tanpa field itu dianggap hanya punya berkas asli.
 */

// Tipe MIME yang diterima binaryFileStore untuk tiap ekstensi Office.
export const OFFICE_MIME_TYPES = Object.freeze({
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
});

export const VERSION_SOURCES = Object.freeze({ OFFICE: 'office', UPLOAD: 'upload' });
export const ORIGINAL_ENTRY_ID = 'original';

// Mengembalikan { kind, label, extension } untuk nama berkas Office (doc/docx/xls/xlsx/ppt/pptx), selain itu null.
export function getOfficeInfo(fileName) {
  const name = sanitizeOfficeFileName(fileName);
  if (name === null) return null;
  const format = OFFICE_FORMATS[name.extension];
  return Object.freeze({ kind: format.kind, label: OFFICE_KIND_LABELS[format.kind], extension: name.extension });
}

export function getItemOfficeInfo(item) {
  return getOfficeInfo(item?.originalFile?.name);
}

function isValidVersion(entry) {
  return Boolean(entry)
    && typeof entry === 'object'
    && typeof entry.id === 'string'
    && entry.id.length > 0
    && Number.isSafeInteger(entry.number)
    && entry.number >= 1
    && isBinaryFileReference(entry.ref)
    && typeof entry.createdAt === 'string'
    && Object.values(VERSION_SOURCES).includes(entry.source);
}

// Versi yang valid saja (entri rusak diabaikan tanpa menghapus data), urut nomor naik.
export function getItemVersions(item) {
  const versions = Array.isArray(item?.versions) ? item.versions.filter(isValidVersion) : [];
  return [...versions].sort((a, b) => a.number - b.number);
}

/*
 * Daftar berkas milik item untuk ditampilkan: berkas asli lebih dulu, lalu versi dari yang terbaru.
 * Setiap entri: { id, kind: 'original' | 'version', label, ref, createdAt, number, source }.
 */
export function listItemFiles(item) {
  if (!isBinaryFileReference(item?.originalFile)) return [];
  const original = Object.freeze({
    id: ORIGINAL_ENTRY_ID,
    kind: 'original',
    label: 'Berkas asli',
    ref: item.originalFile,
    createdAt: null,
    number: 0,
    source: null,
  });
  const versions = getItemVersions(item)
    .reverse()
    .map(entry => Object.freeze({
      id: entry.id,
      kind: 'version',
      label: `Versi ${entry.number}`,
      ref: entry.ref,
      createdAt: entry.createdAt,
      number: entry.number,
      source: entry.source,
    }));
  return [original, ...versions];
}

// Entri yang dilanjutkan saat mengedit: versi terbaru bila ada, selain itu berkas asli.
export function getLatestEntry(item) {
  const entries = listItemFiles(item);
  return entries.length > 1 ? entries[1] : entries[0] ?? null;
}

export function nextVersionNumber(item) {
  const versions = getItemVersions(item);
  return versions.length === 0 ? 1 : versions[versions.length - 1].number + 1;
}

function generateVersionId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return `ver-${globalThis.crypto.randomUUID()}`;
  return `ver-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createVersionEntry({ ref, number, source, basedOn = ORIGINAL_ENTRY_ID, now = Date.now() }) {
  const entry = {
    id: generateVersionId(),
    number,
    ref,
    createdAt: new Date(now).toISOString(),
    source,
    basedOn,
  };
  if (!isValidVersion(entry)) throw new TypeError('Entri versi tidak valid');
  return Object.freeze(entry);
}

export function appendVersion(item, entry) {
  return { ...item, versions: [...(Array.isArray(item.versions) ? item.versions : []), entry] };
}

export function removeVersion(item, versionId) {
  const versions = (Array.isArray(item.versions) ? item.versions : []).filter(entry => entry?.id !== versionId);
  return { ...item, versions };
}

// Nama berkas versi: "<nama asli> (versi N).<ekstensi>", maksimal 255 karakter sesuai batas penyimpanan.
export function buildVersionFileName(originalName, number) {
  const info = getOfficeInfo(originalName);
  if (info === null) throw new TypeError('Bukan berkas Office');
  const base = String(originalName).split(/[\\/]/u).pop();
  const stem = base.slice(0, base.lastIndexOf('.')).replace(/ \(versi \d+\)$/u, '');
  const suffix = ` (versi ${number}).${info.extension}`;
  return `${stem.slice(0, 255 - suffix.length)}${suffix}`;
}

export function createVersionFile(bytes, originalName, number, now = Date.now()) {
  const info = getOfficeInfo(originalName);
  if (info === null) throw new TypeError('Bukan berkas Office');
  return new File([bytes], buildVersionFileName(originalName, number), {
    type: OFFICE_MIME_TYPES[info.extension],
    lastModified: now,
  });
}

// Menghapus biner semua versi item (dipakai saat item dihapus). Berkas asli tidak disentuh. Mengembalikan jumlah gagal.
export async function releaseItemVersions(item, store) {
  let failed = 0;
  for (const entry of getItemVersions(item)) {
    try {
      await store.remove(entry.ref);
    } catch {
      failed += 1;
    }
  }
  return failed;
}

export function formatVersionSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
