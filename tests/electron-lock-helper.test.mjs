import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { createElectronTestLock } from './helpers/electronLock.mjs';

// Semua lock di berkas ini hidup di direktori sementara milik test, bukan node_modules proyek.
async function createTempLockPath() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'unimate-lock-test-'));
  return { dir, lockPath: path.join(dir, 'test.lock') };
}

const exists = async target => fs.access(target).then(() => true, () => false);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function isPending(promise) {
  const marker = Symbol('pending');
  return Promise.race([promise, sleep(150).then(() => marker)]).then(value => value === marker);
}

test('acquire membuat lock dan release menghapusnya', async () => {
  const { dir, lockPath } = await createTempLockPath();
  const lock = createElectronTestLock({ lockPath, pollMs: 10 });
  const release = await lock.acquire();
  assert.equal(await exists(lockPath), true);
  assert.equal(lock.isHeld(), true);
  await release();
  assert.equal(await exists(lockPath), false);
  assert.equal(lock.isHeld(), false);
  await fs.rm(dir, { recursive: true, force: true });
});

test('release idempoten dan aman dipanggil dua kali', async () => {
  const { dir, lockPath } = await createTempLockPath();
  const lock = createElectronTestLock({ lockPath, pollMs: 10 });
  const release = await lock.acquire();
  await release();
  await assert.doesNotReject(release());
  await fs.rm(dir, { recursive: true, force: true });
});

test('acquire kedua menunggu sampai lock pertama dilepas', async () => {
  const { dir, lockPath } = await createTempLockPath();
  const first = createElectronTestLock({ lockPath, pollMs: 10 });
  const second = createElectronTestLock({ lockPath, pollMs: 10 });
  const releaseFirst = await first.acquire();
  const waiting = second.acquire();
  assert.equal(await isPending(waiting), true);
  await releaseFirst();
  const releaseSecond = await waiting;
  assert.equal(second.isHeld(), true);
  await releaseSecond();
  await fs.rm(dir, { recursive: true, force: true });
});

test('pemegang hidup dengan heartbeat tidak dianggap basi walau lama menahan lock', async () => {
  const { dir, lockPath } = await createTempLockPath();
  const holder = createElectronTestLock({ lockPath, pollMs: 10, heartbeatMs: 40, staleMs: 400 });
  const waiter = createElectronTestLock({ lockPath, pollMs: 10, heartbeatMs: 40, staleMs: 400 });
  const releaseHolder = await holder.acquire();
  const waiting = waiter.acquire();
  await sleep(900); // lebih dari 2 x staleMs
  assert.equal(await isPending(waiting), true);
  await releaseHolder();
  await (await waiting)();
  await fs.rm(dir, { recursive: true, force: true });
});

test('lock basi (heartbeat lama) diambil alih', async () => {
  const { dir, lockPath } = await createTempLockPath();
  await fs.mkdir(lockPath);
  const ownerFile = path.join(lockPath, 'owner.json');
  await fs.writeFile(ownerFile, JSON.stringify({ pid: process.pid, token: 'pemilik-lama', acquiredAt: Date.now() }));
  const old = new Date(Date.now() - 60_000);
  await fs.utimes(ownerFile, old, old);
  const lock = createElectronTestLock({ lockPath, pollMs: 10, staleMs: 300 });
  const release = await lock.acquire();
  assert.equal(lock.isHeld(), true);
  await release();
  await fs.rm(dir, { recursive: true, force: true });
});

test('lock milik proses yang sudah mati diambil alih walau heartbeat masih baru', async () => {
  const { dir, lockPath } = await createTempLockPath();
  const child = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' });
  const deadPid = child.pid;
  await new Promise(resolve => child.once('exit', resolve));
  await fs.mkdir(lockPath);
  await fs.writeFile(path.join(lockPath, 'owner.json'), JSON.stringify({ pid: deadPid, token: 'mati', acquiredAt: Date.now() }));
  const lock = createElectronTestLock({ lockPath, pollMs: 10, staleMs: 60_000 });
  const release = await lock.acquire();
  assert.equal(lock.isHeld(), true);
  await release();
  await fs.rm(dir, { recursive: true, force: true });
});

test('direktori lock tanpa owner.json yang lama dianggap basi, yang baru ditunggu', async () => {
  const { dir, lockPath } = await createTempLockPath();
  await fs.mkdir(lockPath);
  const fresh = createElectronTestLock({ lockPath, pollMs: 10, staleMs: 60_000, maxWaitMs: 300 });
  await assert.rejects(fresh.acquire(), /electron_test_lock_timeout/);
  const old = new Date(Date.now() - 120_000);
  await fs.utimes(lockPath, old, old);
  const stale = createElectronTestLock({ lockPath, pollMs: 10, staleMs: 300 });
  await (await stale.acquire())();
  await fs.rm(dir, { recursive: true, force: true });
});

test('pemilik hidup dan segar tidak diambil alih; batas tunggu keras menghasilkan electron_test_lock_timeout', async () => {
  const { dir, lockPath } = await createTempLockPath();
  await fs.mkdir(lockPath);
  await fs.writeFile(path.join(lockPath, 'owner.json'), JSON.stringify({ pid: process.pid, token: 'hidup', acquiredAt: Date.now() }));
  const lock = createElectronTestLock({ lockPath, pollMs: 10, staleMs: 60_000, maxWaitMs: 300 });
  await assert.rejects(lock.acquire(), /electron_test_lock_timeout/);
  assert.equal(await exists(lockPath), true);
  await fs.rm(dir, { recursive: true, force: true });
});

test('release tidak menghapus lock yang sudah diambil alih pihak lain (token berbeda)', async () => {
  const { dir, lockPath } = await createTempLockPath();
  const lock = createElectronTestLock({ lockPath, pollMs: 10 });
  const release = await lock.acquire();
  await fs.writeFile(path.join(lockPath, 'owner.json'), JSON.stringify({ pid: process.pid, token: 'pengambil-alih', acquiredAt: Date.now() }));
  await release();
  assert.equal(await exists(lockPath), true);
  await fs.rm(dir, { recursive: true, force: true });
});

test('dua pengambil lock basi bersamaan: tepat satu menang, yang lain menunggu lalu mendapat giliran', async () => {
  const { dir, lockPath } = await createTempLockPath();
  await fs.mkdir(lockPath);
  const ownerFile = path.join(lockPath, 'owner.json');
  await fs.writeFile(ownerFile, JSON.stringify({ pid: 2 ** 22 + 12345, token: 'basi', acquiredAt: 0 }));
  const old = new Date(Date.now() - 60_000);
  await fs.utimes(ownerFile, old, old);
  const a = createElectronTestLock({ lockPath, pollMs: 10, staleMs: 300 });
  const b = createElectronTestLock({ lockPath, pollMs: 10, staleMs: 300 });
  const pa = a.acquire();
  const pb = b.acquire();
  const first = await Promise.race([pa.then(release => ({ who: 'a', release })), pb.then(release => ({ who: 'b', release }))]);
  assert.notEqual(a.isHeld(), b.isHeld());
  await first.release();
  const second = await (first.who === 'a' ? pb : pa);
  await second();
  await fs.rm(dir, { recursive: true, force: true });
});
