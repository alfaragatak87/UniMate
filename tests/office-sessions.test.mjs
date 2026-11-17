import assert from 'node:assert/strict';
import test from 'node:test';
import { createBinaryFileStore, createMemoryBinaryAdapter } from '../src/services/binaryFileStore.js';
import { OFFICE_MIME_TYPES, getItemVersions, listItemFiles } from '../src/services/fileVersions.js';
import {
  SESSION_ERROR_CODES,
  SESSION_STATES,
  OfficeSessionError,
  _resetOfficeSessionsForTesting,
  closeOfficeSessionById,
  closeSessionsForItem,
  dismissOfficeSessionChange,
  findOfficeSession,
  getOfficeSessionsSnapshot,
  getSessionsForItem,
  markOfficeSessionChanged,
  openEntryInOffice,
  saveSessionAsVersion,
  subscribeOfficeSessions,
} from '../src/services/officeSessions.js';

test.beforeEach(() => {
  _resetOfficeSessionsForTesting();
});

function createStore() {
  return createBinaryFileStore({ adapter: createMemoryBinaryAdapter() });
}

async function createItem(store, name = 'Tugas Akhir.docx') {
  const originalFile = await store.put(new File(['isi-asli'], name, { type: OFFICE_MIME_TYPES.docx }));
  return { id: 101, title: 'Tugas Akhir', originalFile, fileType: 'other' };
}

// Klien palsa: tidak ada aplikasi Office atau Electron sungguhan yang dipanggil.
function createClient(overrides = {}) {
  let counter = 0;
  const log = { opened: [], closed: [], read: [] };
  const client = {
    blobToBytes: async blob => new Uint8Array(await blob.arrayBuffer()),
    openOfficeFileInApp: async ({ fileName, bytes }) => {
      counter += 1;
      log.opened.push({ fileName, bytes });
      return { sessionId: `00000000-0000-4000-8000-00000000000${counter}`, fileName, kind: 'word' };
    },
    readOfficeSession: async sessionId => {
      log.read.push(sessionId);
      return { fileName: 'x.docx', bytes: new TextEncoder().encode(`hasil-edit-${log.read.length}`) };
    },
    closeOfficeSession: async sessionId => { log.closed.push(sessionId); return true; },
    ...overrides,
  };
  return { client, log };
}

function createCommitter(initialItem) {
  let current = initialItem;
  return {
    getItem: id => (current && current.id === id ? current : null),
    commitVersion: async (id, entry) => {
      if (!current || current.id !== id) return false;
      current = { ...current, versions: [...(current.versions ?? []), entry] };
      return true;
    },
    remove: () => { current = null; },
    get current() { return current; },
  };
}

test('membuka berkas asli mendaftarkan sesi dan mengirim isi berkas ke klien', async () => {
  const store = createStore();
  const item = await createItem(store);
  const { client, log } = createClient();
  const seen = [];
  const unsubscribe = subscribeOfficeSessions(() => seen.push(getOfficeSessionsSnapshot().length));

  const entry = listItemFiles(item)[0];
  const session = await openEntryInOffice({ item, entry }, { store, client });

  assert.equal(session.state, SESSION_STATES.OPEN);
  assert.equal(session.entryLabel, 'Berkas asli');
  assert.equal(log.opened[0].fileName, 'Tugas Akhir.docx');
  assert.equal(new TextDecoder().decode(log.opened[0].bytes), 'isi-asli');
  assert.equal(getSessionsForItem(getOfficeSessionsSnapshot(), 101).length, 1);
  assert.deepEqual(seen, [1]);
  unsubscribe();
});

test('snapshot sesi hanya berganti referensi saat ada perubahan', async () => {
  const before = getOfficeSessionsSnapshot();
  assert.equal(getOfficeSessionsSnapshot(), before);

  const store = createStore();
  const item = await createItem(store);
  const { client } = createClient();
  await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });
  assert.notEqual(getOfficeSessionsSnapshot(), before);
});

test('membuka ulang entri yang sama menutup sesi lama, kecuali ada perubahan belum disimpan', async () => {
  const store = createStore();
  const item = await createItem(store);
  const { client, log } = createClient();
  const entry = listItemFiles(item)[0];

  const first = await openEntryInOffice({ item, entry }, { store, client });
  const second = await openEntryInOffice({ item, entry }, { store, client });
  assert.notEqual(first.sessionId, second.sessionId);
  assert.deepEqual(log.closed, [first.sessionId]);
  assert.equal(getOfficeSessionsSnapshot().length, 1);

  markOfficeSessionChanged(second.sessionId);
  await assert.rejects(
    () => openEntryInOffice({ item, entry }, { store, client }),
    error => error instanceof OfficeSessionError && error.code === SESSION_ERROR_CODES.UNSAVED_CHANGES,
  );
  assert.equal(log.opened.length, 2);
  assert.equal(findOfficeSession(second.sessionId).state, SESSION_STATES.CHANGED);
});

test('perubahan ditandai, bisa diabaikan, dan sesi tak dikenal diabaikan', async () => {
  const store = createStore();
  const item = await createItem(store);
  const { client } = createClient();
  const session = await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });

  assert.equal(markOfficeSessionChanged('tidak-ada'), null);
  const changed = markOfficeSessionChanged(session.sessionId, 1_800_000_000_000);
  assert.equal(changed.state, SESSION_STATES.CHANGED);
  assert.equal(changed.changedAt, 1_800_000_000_000);

  assert.equal(dismissOfficeSessionChange(session.sessionId).state, SESSION_STATES.OPEN);
  assert.equal(dismissOfficeSessionChange('tidak-ada'), null);
});

test('menyimpan sebagai versi: berkas tersimpan, item diperbarui, dan versi berikutnya berantai', async () => {
  const store = createStore();
  const item = await createItem(store);
  const { client } = createClient();
  const holder = createCommitter(item);
  const session = await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });
  const options = { sessionId: session.sessionId, getItem: holder.getItem, commitVersion: holder.commitVersion };

  markOfficeSessionChanged(session.sessionId);
  const first = await saveSessionAsVersion(options, { store, client });
  assert.equal(first.number, 1);
  assert.equal(first.basedOn, 'original');
  assert.equal(first.source, 'office');
  assert.equal(first.ref.name, 'Tugas Akhir (versi 1).docx');
  assert.equal(await (await store.get(first.ref)).text(), 'hasil-edit-1');

  const afterFirst = findOfficeSession(session.sessionId);
  assert.equal(afterFirst.state, SESSION_STATES.OPEN);
  assert.equal(afterFirst.savedCount, 1);
  assert.equal(afterFirst.entryLabel, 'Versi 1');

  const second = await saveSessionAsVersion(options, { store, client });
  assert.equal(second.number, 2);
  assert.equal(second.basedOn, first.id);
  assert.equal(getItemVersions(holder.current).length, 2);
  assert.equal(await (await store.get(holder.current.originalFile)).text(), 'isi-asli');
});

test('item hilang saat menyimpan: biner dibersihkan dan sesi berstatus error', async () => {
  const store = createStore();
  const item = await createItem(store);
  const { client } = createClient();
  const holder = createCommitter(item);
  const session = await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });

  let storedRef = null;
  const trackingStore = {
    get: ref => store.get(ref),
    put: async file => { storedRef = await store.put(file); return storedRef; },
    remove: ref => store.remove(ref),
  };
  await assert.rejects(
    () => saveSessionAsVersion({
      sessionId: session.sessionId,
      getItem: holder.getItem,
      commitVersion: async () => false,
    }, { store: trackingStore, client }),
    error => error.code === SESSION_ERROR_CODES.ITEM_MISSING,
  );

  assert.notEqual(storedRef, null);
  await assert.rejects(() => store.get(storedRef));
  const failed = findOfficeSession(session.sessionId);
  assert.equal(failed.state, SESSION_STATES.ERROR);
  assert.equal(failed.errorCode, SESSION_ERROR_CODES.ITEM_MISSING);
});

test('gagal membaca hasil edit: tidak ada biner baru dan galat diteruskan', async () => {
  const store = createStore();
  const item = await createItem(store);
  const holder = createCommitter(item);
  const { client } = createClient({
    readOfficeSession: async () => { throw Object.assign(new Error('x'), { code: 'read_failed' }); },
  });
  const session = await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });

  await assert.rejects(
    () => saveSessionAsVersion({ sessionId: session.sessionId, getItem: holder.getItem, commitVersion: holder.commitVersion }, { store, client }),
    error => error.code === 'read_failed',
  );
  assert.equal(findOfficeSession(session.sessionId).state, SESSION_STATES.ERROR);
  assert.equal(findOfficeSession(session.sessionId).errorCode, 'read_failed');
  assert.deepEqual(getItemVersions(holder.current), []);
});

test('perubahan baru saat sedang menyimpan membuat sesi kembali berstatus changed', async () => {
  const store = createStore();
  const item = await createItem(store);
  const holder = createCommitter(item);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { client } = createClient({
    readOfficeSession: async () => { await gate; return { fileName: 'x.docx', bytes: new TextEncoder().encode('isi') }; },
  });
  const session = await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });
  const options = { sessionId: session.sessionId, getItem: holder.getItem, commitVersion: holder.commitVersion };

  const saving = saveSessionAsVersion(options, { store, client });
  assert.equal(findOfficeSession(session.sessionId).state, SESSION_STATES.SAVING);
  await assert.rejects(() => saveSessionAsVersion(options, { store, client }), error => error.code === SESSION_ERROR_CODES.BUSY);

  markOfficeSessionChanged(session.sessionId);
  release();
  await saving;
  assert.equal(findOfficeSession(session.sessionId).state, SESSION_STATES.CHANGED);
  assert.equal(findOfficeSession(session.sessionId).savedCount, 1);
});

test('menyimpan sesi tak dikenal atau item yang sudah dihapus ditolak tanpa mengubah apa pun', async () => {
  const store = createStore();
  const item = await createItem(store);
  const holder = createCommitter(item);
  const { client, log } = createClient();

  await assert.rejects(
    () => saveSessionAsVersion({ sessionId: 'tidak-ada', getItem: holder.getItem, commitVersion: holder.commitVersion }, { store, client }),
    error => error.code === SESSION_ERROR_CODES.SESSION_UNKNOWN,
  );

  const session = await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });
  holder.remove();
  await assert.rejects(
    () => saveSessionAsVersion({ sessionId: session.sessionId, getItem: holder.getItem, commitVersion: holder.commitVersion }, { store, client }),
    error => error.code === SESSION_ERROR_CODES.ITEM_MISSING,
  );
  assert.equal(findOfficeSession(session.sessionId).state, SESSION_STATES.OPEN);
  assert.equal(log.read.length, 0);
});

test('menutup sesi dan menutup semua sesi milik item', async () => {
  const store = createStore();
  const item = await createItem(store);
  const other = { ...(await createItem(store, 'Lain.docx')), id: 202 };
  const { client, log } = createClient();

  const a = await openEntryInOffice({ item, entry: listItemFiles(item)[0] }, { store, client });
  const b = await openEntryInOffice({ item: other, entry: listItemFiles(other)[0] }, { store, client });

  assert.equal(await closeOfficeSessionById(a.sessionId, { client }), true);
  assert.equal(await closeOfficeSessionById(a.sessionId, { client }), false);
  assert.equal(await closeSessionsForItem(202, { client }), 1);
  assert.deepEqual(log.closed, [a.sessionId, b.sessionId]);
  assert.equal(getOfficeSessionsSnapshot().length, 0);
});
