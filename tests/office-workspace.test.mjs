import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { OFFICE_ERROR_CODES, parseOfficeOpenRequest } from '../shared/office/officeContracts.mjs';

const require = createRequire(import.meta.url);
const { OfficeWorkspaceError, WORKSPACE_DIRECTORY_NAME, createOfficeWorkspace } = require('../electron/office/officeWorkspace.cjs');

// Byte sintetis berbentuk docx (tanda ZIP + nama folder word/ di ekor); bukan dokumen Word sungguhan.
function syntheticDocx(label = 'a') {
  const head = [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00];
  const tail = Array.from(`[Content_Types].xml word/document.xml ${label}`, character => character.charCodeAt(0));
  return Uint8Array.from([...head, ...new Array(600).fill(0), ...tail]);
}

async function createTempRoot(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'unimate-office-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  return { base, root: path.join(base, WORKSPACE_DIRECTORY_NAME) };
}

function openValue(fileName = 'tugas.docx', bytes = syntheticDocx()) {
  const parsed = parseOfficeOpenRequest({ schemaVersion: 1, fileName, bytes });
  assert.equal(parsed.valid, true);
  return parsed.value;
}

async function waitFor(predicate, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  return predicate();
}

// Memajukan mtime agar tanda berkas berubah meski penulisan terjadi dalam milidetik yang sama.
let futureSeconds = 1_900_000_000;
async function rewrite(filePath, bytes) {
  await fs.writeFile(filePath, bytes);
  futureSeconds += 10;
  await fs.utimes(filePath, futureSeconds, futureSeconds);
}

function fastWorkspace(root, overrides = {}) {
  const opened = [];
  const changes = [];
  const workspace = createOfficeWorkspace({
    rootDirectory: root,
    openPath: async target => { opened.push(target); return ''; },
    onChanged: info => changes.push(info),
    pollIntervalMs: 20,
    stableMs: 80,
    readRetryDelaysMs: [0],
    ...overrides,
  });
  return { workspace, opened, changes };
}

test('folder kerja harus bernama office-workspace dan absolut', () => {
  const open = async () => '';
  assert.throws(() => createOfficeWorkspace({ rootDirectory: 'office-workspace', openPath: open }), TypeError);
  assert.throws(() => createOfficeWorkspace({ rootDirectory: path.join(os.tmpdir(), 'folder-lain'), openPath: open }), TypeError);
  assert.throws(() => createOfficeWorkspace({ rootDirectory: path.join(os.tmpdir(), WORKSPACE_DIRECTORY_NAME) }), TypeError);
});

test('initialize membuang sisa sesi lama dan berkas liar di folder kerja', async t => {
  const { root } = await createTempRoot(t);
  await fs.mkdir(path.join(root, 'sisa-sesi'), { recursive: true });
  await fs.writeFile(path.join(root, 'sisa-sesi', 'lama.docx'), syntheticDocx());
  await fs.writeFile(path.join(root, 'liar.txt'), 'x');

  const { workspace } = fastWorkspace(root);
  await workspace.initialize();
  assert.deepEqual(await fs.readdir(root), []);
});

test('openFile menulis salinan identik di folder kerja dan membukanya satu kali', async t => {
  const { root } = await createTempRoot(t);
  const { workspace, opened } = fastWorkspace(root);
  await workspace.initialize();

  const bytes = syntheticDocx('isi-asli');
  const session = await workspace.openFile(openValue('Tugas Akhir.docx', bytes));

  assert.equal(session.fileName, 'Tugas Akhir.docx');
  assert.equal(session.kind, 'word');
  assert.match(session.sessionId, /^[a-f0-9-]{36}$/u);
  assert.equal(opened.length, 1);
  assert.equal(path.dirname(path.dirname(opened[0])), root);
  assert.equal(path.basename(opened[0]), 'Tugas Akhir.docx');
  assert.deepEqual(new Uint8Array(await fs.readFile(opened[0])), bytes);
  assert.equal(workspace.getOpenSessionCount(), 1);
  await workspace.dispose();
});

test('openFile menolak nama dengan pemisah path, isi bukan byte, dan folder yang belum disiapkan', async t => {
  const { root } = await createTempRoot(t);
  const { workspace, opened } = fastWorkspace(root);

  await assert.rejects(() => workspace.openFile(openValue()), error => error.code === OFFICE_ERROR_CODES.INVALID_REQUEST);

  await workspace.initialize();
  const base = openValue();
  for (const value of [
    { ...base, fileName: '../keluar.docx' },
    { ...base, fileName: 'sub/dokumen.docx' },
    { ...base, fileName: 'C:\\x\\dokumen.docx' },
    { ...base, fileName: 'setup.exe' },
    { ...base, bytes: 'bukan byte' },
    null,
  ]) {
    await assert.rejects(() => workspace.openFile(value), error => error instanceof OfficeWorkspaceError && error.code === OFFICE_ERROR_CODES.INVALID_REQUEST);
  }
  assert.equal(opened.length, 0);
  assert.deepEqual(await fs.readdir(root), []);
});

test('aplikasi Office gagal terbuka: galat open_failed dan tidak ada sisa berkas', async t => {
  const { root } = await createTempRoot(t);
  const workspace = createOfficeWorkspace({
    rootDirectory: root,
    openPath: async () => 'Failed to open path',
    pollIntervalMs: 20,
  });
  await workspace.initialize();

  await assert.rejects(() => workspace.openFile(openValue()), error => error.code === OFFICE_ERROR_CODES.OPEN_FAILED);
  assert.equal(workspace.getOpenSessionCount(), 0);
  assert.deepEqual(await fs.readdir(root), []);
});

test('batas jumlah sesi terbuka dijaga', async t => {
  const { root } = await createTempRoot(t);
  const { workspace } = fastWorkspace(root, { maxOpenSessions: 2 });
  await workspace.initialize();

  await workspace.openFile(openValue('a.docx'));
  await workspace.openFile(openValue('b.docx'));
  await assert.rejects(() => workspace.openFile(openValue('c.docx')), error => error.code === OFFICE_ERROR_CODES.TOO_MANY_OPEN);
  assert.equal((await fs.readdir(root)).length, 2);
  await workspace.dispose();
});

test('perubahan berkas dilaporkan sekali setelah stabil, dan tanpa perubahan tidak ada laporan', async t => {
  const { root } = await createTempRoot(t);
  const { workspace, opened, changes } = fastWorkspace(root);
  await workspace.initialize();
  const session = await workspace.openFile(openValue('tugas.docx'));

  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(changes.length, 0);

  await rewrite(opened[0], syntheticDocx('edit-1'));
  assert.equal(await waitFor(() => changes.length === 1), true);
  assert.deepEqual(changes[0], { sessionId: session.sessionId, fileName: 'tugas.docx' });

  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(changes.length, 1);

  await rewrite(opened[0], syntheticDocx('edit-2'));
  assert.equal(await waitFor(() => changes.length === 2), true);
  await workspace.dispose();
});

test('penyimpanan beruntun cepat hanya dilaporkan setelah berhenti berubah', async t => {
  const { root } = await createTempRoot(t);
  const { workspace, opened, changes } = fastWorkspace(root, { stableMs: 300 });
  await workspace.initialize();
  await workspace.openFile(openValue('tugas.docx'));

  for (let index = 0; index < 4; index += 1) {
    await rewrite(opened[0], syntheticDocx(`cepat-${index}`));
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  assert.equal(changes.length, 0);
  assert.equal(await waitFor(() => changes.length === 1), true);
  await workspace.dispose();
});

test('readFile mengembalikan isi terbaru dan menolak isi yang rusak atau bukan Office', async t => {
  const { root } = await createTempRoot(t);
  const { workspace, opened } = fastWorkspace(root);
  await workspace.initialize();
  const session = await workspace.openFile(openValue('tugas.docx'));

  const edited = syntheticDocx('hasil-edit');
  await rewrite(opened[0], edited);
  const result = await workspace.readFile(session.sessionId);
  assert.equal(result.fileName, 'tugas.docx');
  assert.deepEqual(result.bytes, edited);

  await rewrite(opened[0], Uint8Array.from([0x4D, 0x5A, 0x90, 0x00, 1, 2, 3]));
  await assert.rejects(() => workspace.readFile(session.sessionId), error => error.code === OFFICE_ERROR_CODES.CONTENT_MISMATCH);

  await fs.rm(opened[0]);
  await assert.rejects(() => workspace.readFile(session.sessionId), error => error.code === OFFICE_ERROR_CODES.READ_FAILED);

  await assert.rejects(() => workspace.readFile('3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b'), error => error.code === OFFICE_ERROR_CODES.SESSION_NOT_FOUND);
  await workspace.dispose();
});

test('closeSession menghapus salinan dan menghentikan pemantauan', async t => {
  const { root } = await createTempRoot(t);
  const { workspace, opened, changes } = fastWorkspace(root);
  await workspace.initialize();
  const session = await workspace.openFile(openValue('tugas.docx'));

  await workspace.closeSession(session.sessionId);
  assert.equal(workspace.getOpenSessionCount(), 0);
  assert.deepEqual(await fs.readdir(root), []);

  await assert.rejects(() => workspace.closeSession(session.sessionId), error => error.code === OFFICE_ERROR_CODES.SESSION_NOT_FOUND);
  await assert.rejects(() => workspace.readFile(session.sessionId), error => error.code === OFFICE_ERROR_CODES.SESSION_NOT_FOUND);

  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(changes.length, 0);
  assert.equal(opened.length, 1);
});

test('dispose menghapus semua salinan sementara', async t => {
  const { root } = await createTempRoot(t);
  const { workspace } = fastWorkspace(root);
  await workspace.initialize();
  await workspace.openFile(openValue('a.docx'));
  await workspace.openFile(openValue('b.docx'));
  assert.equal((await fs.readdir(root)).length, 2);

  await workspace.dispose();
  assert.equal(workspace.getOpenSessionCount(), 0);
  assert.deepEqual(await fs.readdir(root), []);
});

test('galat pemberitahuan perubahan tidak menghentikan pemantauan', async t => {
  const { root } = await createTempRoot(t);
  let calls = 0;
  const workspace = createOfficeWorkspace({
    rootDirectory: root,
    openPath: async () => '',
    onChanged: () => { calls += 1; throw new Error('listener rusak'); },
    pollIntervalMs: 20,
    stableMs: 60,
  });
  await workspace.initialize();
  const session = await workspace.openFile(openValue('tugas.docx'));
  const filePath = path.join(root, session.sessionId, 'tugas.docx');

  await rewrite(filePath, syntheticDocx('satu'));
  assert.equal(await waitFor(() => calls === 1), true);
  await rewrite(filePath, syntheticDocx('dua'));
  assert.equal(await waitFor(() => calls === 2), true);
  await workspace.dispose();
});

// Pengganti penghapus folder: gagal (seperti berkas yang masih dipegang Office) sebanyak `failures` kali, lalu berhasil.
function lockedRemover(failures) {
  const state = { calls: 0, remaining: failures };
  const impl = async directory => {
    state.calls += 1;
    if (state.remaining > 0) {
      state.remaining -= 1;
      const error = new Error('EBUSY: resource busy or locked');
      error.code = 'EBUSY';
      throw error;
    }
    await fs.rm(directory, { recursive: true, force: true });
  };
  return { state, impl };
}

test('closeSession saat berkas terkunci mencatat sisa lalu menghapusnya sendiri begitu kunci lepas', async t => {
  const { root } = await createTempRoot(t);
  const locked = lockedRemover(2);
  const { workspace } = fastWorkspace(root, { removeDirectoryImpl: locked.impl, cleanupRetryIntervalMs: 30 });
  await workspace.initialize();
  const session = await workspace.openFile(openValue('tugas.docx'));

  await workspace.closeSession(session.sessionId);
  assert.equal(workspace.getPendingRemovalCount(), 1, 'sisa dicatat, bukan dilupakan');
  assert.equal((await fs.readdir(root)).length, 1, 'salinan masih ada selagi terkunci');

  assert.equal(await waitFor(() => workspace.getPendingRemovalCount() === 0, 3000), true);
  assert.deepEqual(await fs.readdir(root), []);
  const callsAfterClean = locked.state.calls;
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(locked.state.calls, callsAfterClean, 'penghitung waktu berhenti setelah semua bersih');
});

test('dispose mencoba ulang singkat dan berhasil bila kunci lepas sebelum batas percobaan', async t => {
  const { root } = await createTempRoot(t);
  const locked = lockedRemover(2);
  const { workspace } = fastWorkspace(root, {
    removeDirectoryImpl: locked.impl,
    cleanupRetryIntervalMs: 60_000,
    disposeRetryAttempts: 5,
    disposeRetryDelayMs: 10,
  });
  await workspace.initialize();
  await workspace.openFile(openValue('a.docx'));

  await workspace.dispose();
  assert.equal(workspace.getPendingRemovalCount(), 0);
  assert.deepEqual(await fs.readdir(root), []);
});

test('dispose berhenti setelah batas percobaan bila berkas tetap terkunci (sisa dibersihkan saat startup)', async t => {
  const { root } = await createTempRoot(t);
  const locked = lockedRemover(Number.MAX_SAFE_INTEGER);
  const { workspace } = fastWorkspace(root, {
    removeDirectoryImpl: locked.impl,
    cleanupRetryIntervalMs: 60_000,
    disposeRetryAttempts: 3,
    disposeRetryDelayMs: 5,
  });
  await workspace.initialize();
  await workspace.openFile(openValue('a.docx'));

  await workspace.dispose();
  assert.equal(workspace.getPendingRemovalCount(), 1);
  assert.equal((await fs.readdir(root)).length, 1);

  // Startup berikutnya (instans baru dengan penghapus normal) membersihkan sisa itu.
  const next = fastWorkspace(root);
  await next.workspace.initialize();
  assert.deepEqual(await fs.readdir(root), []);
});

test('initialize yang gagal menghapus sisa lama mencatatnya dan mencoba lagi berkala', async t => {
  const { root } = await createTempRoot(t);
  await fs.mkdir(path.join(root, 'sisa-lama'), { recursive: true });
  await fs.writeFile(path.join(root, 'sisa-lama', 'lama.docx'), syntheticDocx('lama'));
  const locked = lockedRemover(1);
  const { workspace } = fastWorkspace(root, { removeDirectoryImpl: locked.impl, cleanupRetryIntervalMs: 30 });

  await workspace.initialize();
  assert.equal(workspace.getPendingRemovalCount(), 1);

  assert.equal(await waitFor(() => workspace.getPendingRemovalCount() === 0, 3000), true);
  assert.deepEqual(await fs.readdir(root), []);
  await workspace.dispose();
});
