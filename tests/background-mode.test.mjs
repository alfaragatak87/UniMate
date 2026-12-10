import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  BACKGROUND_IPC_CHANNEL,
  applyLoginItem,
  createBackgroundSettingsStore,
  registerBackgroundHandlers,
} = require('../electron/background/backgroundMode.cjs');

// Folder sementara terisolasi; tidak menyentuh userData UniMate asli.
async function withDir(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'unimate-bg-'));
  try { await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

test('nilai bawaan: tetap jalan di latar belakang, tidak ikut menyala bersama Windows', async () => {
  await withDir(async dir => {
    const store = createBackgroundSettingsStore({ directoryPath: dir });
    assert.deepEqual({ ...(await store.load()) }, { runInBackground: true, openAtLogin: false });
  });
});

test('simpan lalu muat ulang; berkas rusak kembali ke bawaan', async () => {
  await withDir(async dir => {
    const store = createBackgroundSettingsStore({ directoryPath: dir });
    await store.save({ runInBackground: false, openAtLogin: true });
    const again = createBackgroundSettingsStore({ directoryPath: dir });
    assert.deepEqual({ ...(await again.load()) }, { runInBackground: false, openAtLogin: true });
    assert.match(await readFile(join(dir, 'app-background.v1.json'), 'utf8'), /"schemaVersion":1/);
    await writeFile(join(dir, 'app-background.v1.json'), '{rusak');
    assert.deepEqual({ ...(await createBackgroundSettingsStore({ directoryPath: dir }).load()) }, { runInBackground: true, openAtLogin: false });
  });
});

test('nilai bukan boolean ditolak; lokasi relatif ditolak', async () => {
  await withDir(async dir => {
    const store = createBackgroundSettingsStore({ directoryPath: dir });
    await assert.rejects(store.save({ runInBackground: 'ya', openAtLogin: false }));
  });
  assert.throws(() => createBackgroundSettingsStore({ directoryPath: 'relatif' }));
});

test('applyLoginItem hanya untuk aplikasi terpasang dan menyertakan argumen tersembunyi', () => {
  const calls = [];
  applyLoginItem({ isPackaged: false, setLoginItemSettings: v => calls.push(v) }, true);
  assert.equal(calls.length, 0);
  applyLoginItem({ isPackaged: true, setLoginItemSettings: v => calls.push(v) }, true);
  assert.deepEqual(calls, [{ openAtLogin: true, args: ['--hidden'] }]);
});

test('IPC: pengirim tak dipercaya dan permintaan tidak valid mendapat null', async () => {
  await withDir(async dir => {
    const handlers = new Map();
    const ipcMain = { handle: (ch, fn) => handlers.set(ch, fn), removeHandler: ch => handlers.delete(ch) };
    const store = createBackgroundSettingsStore({ directoryPath: dir });
    await store.load();
    let trusted = true;
    const senderPolicy = { assertTrusted() { if (!trusted) throw new Error('ditolak'); } };
    const registration = registerBackgroundHandlers({ ipcMain, senderPolicy, store, app: { isPackaged: false } });
    const call = request => handlers.get(BACKGROUND_IPC_CHANNEL)({}, request);
    assert.deepEqual({ ...(await call({ operation: 'get' })) }, { runInBackground: true, openAtLogin: false });
    assert.deepEqual({ ...(await call({ operation: 'set', runInBackground: false, openAtLogin: false })) }, { runInBackground: false, openAtLogin: false });
    assert.equal(await call({ operation: 'set', runInBackground: 1, openAtLogin: false }), null);
    assert.equal(await call({ operation: 'hapus' }), null);
    trusted = false;
    assert.equal(await call({ operation: 'get' }), null);
    registration.dispose();
    assert.equal(handlers.size, 0);
  });
});
