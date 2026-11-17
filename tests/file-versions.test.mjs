import assert from 'node:assert/strict';
import test from 'node:test';
import { createBinaryFileStore, createMemoryBinaryAdapter } from '../src/services/binaryFileStore.js';
import {
  OFFICE_MIME_TYPES,
  ORIGINAL_ENTRY_ID,
  VERSION_SOURCES,
  appendVersion,
  buildVersionFileName,
  createVersionEntry,
  createVersionFile,
  formatVersionSize,
  getItemOfficeInfo,
  getItemVersions,
  getLatestEntry,
  getOfficeInfo,
  listItemFiles,
  nextVersionNumber,
  releaseItemVersions,
  removeVersion,
} from '../src/services/fileVersions.js';

function createStore() {
  return createBinaryFileStore({ adapter: createMemoryBinaryAdapter() });
}

async function storeFile(store, name, type, content = 'isi') {
  return store.put(new File([content], name, { type }));
}

async function itemWithVersions(store, versionCount) {
  const original = await storeFile(store, 'Tugas Akhir.docx', OFFICE_MIME_TYPES.docx, 'asli');
  let item = { id: 1, title: 'Tugas Akhir', originalFile: original, fileType: 'other' };
  for (let number = 1; number <= versionCount; number += 1) {
    const ref = await storeFile(store, `Tugas Akhir (versi ${number}).docx`, OFFICE_MIME_TYPES.docx, `v${number}`);
    item = appendVersion(item, createVersionEntry({ ref, number, source: VERSION_SOURCES.OFFICE, now: 1_800_000_000_000 + number }));
  }
  return item;
}

test('jenis berkas Office dikenali dari ekstensi, selain itu null', () => {
  assert.deepEqual({ ...getOfficeInfo('Tugas.DOCX') }, { kind: 'word', label: 'Word', extension: 'docx' });
  assert.equal(getOfficeInfo('rekap.xlsx').label, 'Excel');
  assert.equal(getOfficeInfo('slide.pptx').label, 'PowerPoint');
  assert.equal(getOfficeInfo('catatan.pdf'), null);
  assert.equal(getOfficeInfo('setup.exe'), null);
  assert.equal(getOfficeInfo(undefined), null);
  assert.equal(getItemOfficeInfo({ originalFile: { name: 'a.docm' } }), null);
  assert.equal(getItemOfficeInfo({}), null);
});

test('tipe MIME enam format Office diterima penyimpanan biner', async () => {
  const store = createStore();
  for (const [extension, mime] of Object.entries(OFFICE_MIME_TYPES)) {
    const ref = await storeFile(store, `berkas.${extension}`, mime);
    assert.equal(ref.mimeType, mime, extension);
  }
});

test('item lama tanpa versions hanya punya berkas asli', async () => {
  const store = createStore();
  const original = await storeFile(store, 'lama.docx', OFFICE_MIME_TYPES.docx);
  const item = { id: 5, title: 'Lama', originalFile: original };

  assert.deepEqual(getItemVersions(item), []);
  const files = listItemFiles(item);
  assert.deepEqual(files.map(entry => entry.id), [ORIGINAL_ENTRY_ID]);
  assert.equal(files[0].label, 'Berkas asli');
  assert.equal(getLatestEntry(item).id, ORIGINAL_ENTRY_ID);
  assert.equal(nextVersionNumber(item), 1);
  assert.deepEqual(listItemFiles({ id: 6 }), []);
  assert.equal(getLatestEntry({ id: 6 }), null);
});

test('daftar berkas: asli dulu, lalu versi terbaru di atas; nomor berikutnya naik', async () => {
  const store = createStore();
  const item = await itemWithVersions(store, 3);

  const files = listItemFiles(item);
  assert.deepEqual(files.map(entry => entry.label), ['Berkas asli', 'Versi 3', 'Versi 2', 'Versi 1']);
  assert.equal(getLatestEntry(item).label, 'Versi 3');
  assert.equal(nextVersionNumber(item), 4);
  assert.equal(files[1].createdAt, new Date(1_800_000_000_003).toISOString());
});

test('entri versi yang rusak diabaikan tanpa menghapus data', async () => {
  const store = createStore();
  let item = await itemWithVersions(store, 1);
  item = {
    ...item,
    versions: [
      ...item.versions,
      null,
      { id: '', number: 2, ref: item.versions[0].ref, createdAt: 'x', source: 'office' },
      { id: 'a', number: 0, ref: item.versions[0].ref, createdAt: 'x', source: 'office' },
      { id: 'b', number: 3, ref: { id: 'rusak' }, createdAt: 'x', source: 'office' },
      { id: 'c', number: 4, ref: item.versions[0].ref, createdAt: 'x', source: 'tak-dikenal' },
    ],
  };

  assert.equal(getItemVersions(item).length, 1);
  assert.equal(item.versions.length, 6);
  assert.equal(nextVersionNumber(item), 2);
});

test('appendVersion dan removeVersion tidak mengubah objek asal', async () => {
  const store = createStore();
  const item = await itemWithVersions(store, 2);

  const targetId = item.versions[0].id;
  const without = removeVersion(item, targetId);
  assert.equal(item.versions.length, 2);
  assert.equal(without.versions.length, 1);
  assert.equal(without.versions.some(entry => entry.id === targetId), false);

  const ref = await storeFile(store, 'Tugas Akhir (versi 3).docx', OFFICE_MIME_TYPES.docx);
  const added = appendVersion(item, createVersionEntry({ ref, number: 3, source: VERSION_SOURCES.UPLOAD, basedOn: item.versions[1].id }));
  assert.equal(item.versions.length, 2);
  assert.equal(added.versions.length, 3);
  assert.equal(appendVersion({ id: 9 }, createVersionEntry({ ref, number: 1, source: VERSION_SOURCES.UPLOAD })).versions.length, 1);
});

test('entri versi baru divalidasi', async () => {
  const store = createStore();
  const ref = await storeFile(store, 'a.docx', OFFICE_MIME_TYPES.docx);
  assert.throws(() => createVersionEntry({ ref: { id: 'bukan-ref' }, number: 1, source: 'office' }), TypeError);
  assert.throws(() => createVersionEntry({ ref, number: 0, source: 'office' }), TypeError);
  assert.throws(() => createVersionEntry({ ref, number: 1, source: 'lain' }), TypeError);
  const entry = createVersionEntry({ ref, number: 1, source: 'office', now: 1_800_000_000_000 });
  assert.equal(entry.basedOn, ORIGINAL_ENTRY_ID);
  assert.equal(entry.createdAt, '2027-01-15T08:00:00.000Z');
  assert.match(entry.id, /^ver-/u);
});

test('nama berkas versi memakai nama asli tanpa menumpuk sufiks dan sesuai batas 255 karakter', () => {
  assert.equal(buildVersionFileName('Tugas Akhir.docx', 1), 'Tugas Akhir (versi 1).docx');
  assert.equal(buildVersionFileName('Tugas Akhir (versi 2).docx', 3), 'Tugas Akhir (versi 3).docx');
  assert.equal(buildVersionFileName('C:\\x\\Rekap.XLSX', 2), 'Rekap (versi 2).xlsx');
  const long = buildVersionFileName(`${'a'.repeat(300)}.docx`, 12);
  assert.equal(long.length <= 255, true);
  assert.equal(long.endsWith(' (versi 12).docx'), true);
  assert.throws(() => buildVersionFileName('catatan.pdf', 1), TypeError);
});

test('berkas versi dapat disimpan ke penyimpanan biner dan isinya utuh', async () => {
  const store = createStore();
  const bytes = Uint8Array.from([80, 75, 3, 4, 1, 2, 3]);
  const file = createVersionFile(bytes, 'Tugas.docx', 2, 1_800_000_000_000);
  assert.equal(file.name, 'Tugas (versi 2).docx');
  assert.equal(file.type, OFFICE_MIME_TYPES.docx);

  const ref = await store.put(file);
  const blob = await store.get(ref);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
});

test('releaseItemVersions menghapus biner versi tetapi tidak berkas asli', async () => {
  const store = createStore();
  const item = await itemWithVersions(store, 2);

  assert.equal(await releaseItemVersions(item, store), 0);
  for (const entry of item.versions) await assert.rejects(() => store.get(entry.ref));
  assert.equal((await store.get(item.originalFile)).size, 4);

  const failing = { remove: async () => { throw new Error('gagal'); } };
  assert.equal(await releaseItemVersions(item, failing), 2);
});

test('ukuran berkas diformat ringkas', () => {
  assert.equal(formatVersionSize(512), '512 B');
  assert.equal(formatVersionSize(2048), '2 KB');
  assert.equal(formatVersionSize(3 * 1024 * 1024), '3.0 MB');
  assert.equal(formatVersionSize(-1), '');
  assert.equal(formatVersionSize(Number.NaN), '');
});
