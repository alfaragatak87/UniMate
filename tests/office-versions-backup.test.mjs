import fs from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PORTABLE_BACKUP_MAX_BINARY_BYTES,
  createPortableAcademicBackup,
} from '../src/services/portableAcademicBackup.js';
import { createPortableRestorePlan } from '../src/services/portableAcademicRestorePlan.js';
import { executePortableRestore } from '../src/services/portableAcademicRestoreEngine.js';
import { createBinaryFileStore, createMemoryBinaryAdapter } from '../src/services/binaryFileStore.js';
import {
  VERSION_SOURCES,
  appendVersion,
  createVersionEntry,
  getItemVersions,
  listItemFiles,
} from '../src/services/fileVersions.js';

const FIXED_DATE = 1_800_000_000_000;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function createSyntheticFile(name, content, mimeType = DOCX_MIME) {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  return {
    name,
    type: mimeType,
    size: bytes.byteLength,
    lastModified: FIXED_DATE,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
}

function createStore() {
  let id = 0;
  return createBinaryFileStore({
    adapter: createMemoryBinaryAdapter(),
    cryptoImpl: { randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}` },
    now: () => FIXED_DATE,
  });
}

function createStorage(tasks = []) {
  const values = new Map([
    ['college_tasks', JSON.stringify(tasks)],
    ['college_semesters', '[]'],
    ['college_projects', '[]'],
    ['college_thesis', JSON.stringify({ todo: [], inProgress: [], review: [], done: [] })],
  ]);
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, String(value)); },
    removeItem: key => { values.delete(key); },
  };
}

// Item Tasks dengan berkas asli dan beberapa versi hasil edit, dibuat dengan helper produksi (fileVersions).
async function createOfficeTask(store, versionCount = 2) {
  const original = await store.put(createSyntheticFile('Makalah.docx', 'isi-asli'));
  let item = { id: 'task-office', title: 'Makalah Sintetis', deadline: '2026-12-01', status: 'todo', originalFile: original };
  for (let number = 1; number <= versionCount; number += 1) {
    const ref = await store.put(createSyntheticFile(`Makalah (versi ${number}).docx`, `isi-versi-${number}`));
    item = appendVersion(item, createVersionEntry({ ref, number, source: VERSION_SOURCES.OFFICE, now: FIXED_DATE }));
  }
  return item;
}

test('A1.5: versi Office ikut cadangan portabel (berkas asli dan setiap versi)', async () => {
  const store = createStore();
  const item = await createOfficeTask(store);
  const storage = createStorage([item]);

  const backup = await createPortableAcademicBackup(storage, { binaryStore: store, now: () => new Date(FIXED_DATE) });

  assert.equal(backup.binaries.length, 3);
  const ids = new Set(backup.binaries.map(entry => entry.reference.id));
  for (const entry of listItemFiles(item)) assert.ok(ids.has(entry.ref.id), `${entry.label} ada di cadangan`);
});

test('A1.5: restore ke perangkat kosong memulihkan daftar versi dan isi setiap berkas', async () => {
  const sourceStore = createStore();
  const item = await createOfficeTask(sourceStore);
  const backup = await createPortableAcademicBackup(createStorage([item]), {
    binaryStore: sourceStore,
    now: () => new Date(FIXED_DATE),
  });

  const targetStorage = createStorage([]);
  const targetStore = createStore();
  const result = await executePortableRestore(JSON.stringify(backup), targetStorage, { binaryStore: targetStore });

  assert.equal(result.success, true);
  assert.equal(result.restored.tasks, 1);
  assert.equal(result.restored.binaries, 3);

  const [restored] = JSON.parse(targetStorage.getItem('college_tasks'));
  assert.deepEqual(restored, item);
  assert.deepEqual(getItemVersions(restored).map(version => version.number), [1, 2]);

  const contents = [];
  for (const entry of listItemFiles(restored)) {
    contents.push(await (await targetStore.get(entry.ref)).text());
  }
  assert.deepEqual(contents.sort(), ['isi-asli', 'isi-versi-1', 'isi-versi-2']);
});

test('A1.5: cadangan lama tanpa versi tetap dipulihkan seperti sebelumnya', async () => {
  const sourceStore = createStore();
  const original = await sourceStore.put(createSyntheticFile('Lama.docx', 'isi-lama'));
  const legacy = { id: 'task-lama', title: 'Tugas Lama', deadline: '2026-11-01', status: 'todo', originalFile: original };
  const backup = await createPortableAcademicBackup(createStorage([legacy]), {
    binaryStore: sourceStore,
    now: () => new Date(FIXED_DATE),
  });

  const targetStorage = createStorage([]);
  const result = await executePortableRestore(JSON.stringify(backup), targetStorage, { binaryStore: createStore() });

  assert.equal(result.success, true);
  const [restored] = JSON.parse(targetStorage.getItem('college_tasks'));
  assert.equal(restored.versions, undefined);
  assert.equal(listItemFiles(restored).length, 1);
});

test('A1.5: rencana restore di perangkat yang sama menandai tugas dan berkas tak berubah sebagai identik', async () => {
  const store = createStore();
  const item = await createOfficeTask(store);
  const storage = createStorage([item]);
  const backup = await createPortableAcademicBackup(storage, { binaryStore: store, now: () => new Date(FIXED_DATE) });

  const plan = await createPortableRestorePlan(JSON.stringify(backup), storage, { binaryStore: store });

  assert.equal(plan.entities.tasks[0].status, 'unchanged');
  assert.equal(plan.entities.binaries.every(entry => entry.status === 'unchanged'), true);
  assert.equal(plan.summary.conflicts, 0);
});

test('A1.5: versi yang ditambah setelah cadangan dilaporkan sebagai konflik, bukan ditimpa diam-diam', async () => {
  const store = createStore();
  const item = await createOfficeTask(store, 1);
  const backup = await createPortableAcademicBackup(createStorage([item]), {
    binaryStore: store,
    now: () => new Date(FIXED_DATE),
  });

  // Setelah cadangan dibuat, pengguna menambah versi 2 di perangkat ini.
  const ref = await store.put(createSyntheticFile('Makalah (versi 2).docx', 'isi-versi-2'));
  const newer = appendVersion(item, createVersionEntry({ ref, number: 2, source: VERSION_SOURCES.OFFICE, now: FIXED_DATE }));
  const storage = createStorage([newer]);
  const before = storage.getItem('college_tasks');

  const plan = await createPortableRestorePlan(JSON.stringify(backup), storage, { binaryStore: store });
  assert.equal(plan.entities.tasks[0].status, 'conflict');
  assert.match(plan.entities.tasks[0].reason, /versi berkas/u);
  assert.ok(plan.summary.conflicts >= 1);

  await assert.rejects(() => executePortableRestore(JSON.stringify(backup), storage, { binaryStore: store }));
  assert.equal(storage.getItem('college_tasks'), before, 'data lokal tidak berubah');
});

test('A1.5: versi yang berkasnya hilang menggagalkan seluruh ekspor tanpa cadangan parsial', async () => {
  const store = createStore();
  const item = await createOfficeTask(store);
  const [newest] = getItemVersions(item).slice(-1);
  await store.remove(newest.ref);

  await assert.rejects(
    () => createPortableAcademicBackup(createStorage([item]), { binaryStore: store, now: () => new Date(FIXED_DATE) }),
    error => error.code === 'binary_unavailable',
  );
});

test('A1.5: total berkas melewati batas cadangan ditolak dengan kode jelas (versi menambah ukuran)', async () => {
  const store = createStore();
  const chunk = new Uint8Array(20 * 1024 * 1024);
  const original = await store.put(createSyntheticFile('Besar.docx', chunk));
  let item = { id: 'task-besar', title: 'Besar', deadline: '2026-12-31', status: 'todo', originalFile: original };
  const ref = await store.put(createSyntheticFile('Besar (versi 1).docx', chunk));
  item = appendVersion(item, createVersionEntry({ ref, number: 1, source: VERSION_SOURCES.OFFICE, now: FIXED_DATE }));
  assert.ok(original.size + ref.size > PORTABLE_BACKUP_MAX_BINARY_BYTES);

  await assert.rejects(
    () => createPortableAcademicBackup(createStorage([item]), { binaryStore: store, now: () => new Date(FIXED_DATE) }),
    error => error.code === 'binary_data_too_large',
  );
});

test('A1.5: UI ekspor lengkap memberi pesan khusus saat berkas melebihi batas cadangan', async () => {
  const source = await fs.readFile(new URL('../src/components/DataBackup.jsx', import.meta.url), 'utf8');
  assert.match(source, /binary_data_too_large/u);
  assert.match(source, /too_many_files/u);
  assert.match(source, /Total berkas melebihi batas cadangan/u);
  assert.match(source, /Pastikan berkas lokal tersedia/u);
});
