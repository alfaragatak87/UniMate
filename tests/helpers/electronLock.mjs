/**
 * electronLock.mjs
 *
 * Lock antar-proses untuk test yang meluncurkan Electron. Menggantikan sembilan salinan fungsi
 * acquireElectronTestLock() lama (mkdir + batas tunggu tetap 120-180 detik).
 *
 * Perbedaan penting:
 * - Menunggu tidak dibatasi waktu tetap selama pemegang lock masih hidup. Pemegang menulis heartbeat
 *   (mtime owner.json) berkala. Lock dianggap basi bila heartbeat lebih tua dari staleMs, atau PID
 *   pemiliknya sudah mati, lalu diambil alih secara atomik (rename). Batas tunggu keras (maxWaitMs)
 *   hanya jaring pengaman.
 * - registerElectronTestLock() memegang lock di hook before/after tingkat berkas, sehingga waktu antre
 *   TIDAK dihitung terhadap timeout masing-masing test (penyebab flake electron_lock_timeout).
 * - release() hanya menghapus lock bila token pemilik masih cocok.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';

const DEFAULT_STALE_MS = 20_000;
const DEFAULT_HEARTBEAT_MS = 2_000;
const DEFAULT_POLL_MS = 100;
const DEFAULT_MAX_WAIT_MS = 30 * 60 * 1000;
const OWNER_FILE_NAME = 'owner.json';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

export function defaultElectronLockPath(lockName = '.unimate-electron-test.lock') {
  const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  return path.join(repositoryRoot, 'node_modules', lockName);
}

export function createElectronTestLock({
  lockPath,
  staleMs = DEFAULT_STALE_MS,
  heartbeatMs = DEFAULT_HEARTBEAT_MS,
  pollMs = DEFAULT_POLL_MS,
  maxWaitMs = DEFAULT_MAX_WAIT_MS,
} = {}) {
  if (typeof lockPath !== 'string' || lockPath === '') throw new TypeError('lockPath wajib diisi');
  const ownerFile = path.join(lockPath, OWNER_FILE_NAME);
  let held = false;

  async function readOwner() {
    try {
      const parsed = JSON.parse(await fs.readFile(ownerFile, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  async function isStale() {
    const owner = await readOwner();
    const stat = await fs.stat(owner ? ownerFile : lockPath).catch(() => null);
    if (!stat) return false; // lock baru saja dilepas, loop berikutnya akan mencoba mkdir
    if (owner && !isProcessAlive(owner.pid)) return true;
    return Date.now() - stat.mtimeMs > staleMs;
  }

  async function takeOverStale(token) {
    // rename atomik: hanya satu pengambil alih yang berhasil, yang lain mendapat ENOENT dan mengulang.
    const parked = `${lockPath}.stale-${token}`;
    try {
      await fs.rename(lockPath, parked);
      await fs.rm(parked, { recursive: true, force: true });
    } catch {
      /* sudah diambil alih pihak lain */
    }
  }

  async function acquire() {
    const token = crypto.randomUUID();
    const deadline = Date.now() + maxWaitMs;

    for (;;) {
      try {
        await fs.mkdir(lockPath);
        try {
          await fs.writeFile(ownerFile, JSON.stringify({ pid: process.pid, token, acquiredAt: Date.now() }));
        } catch (error) {
          await fs.rm(lockPath, { recursive: true, force: true });
          throw error;
        }
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      if (await isStale()) {
        await takeOverStale(token);
        continue;
      }
      if (Date.now() >= deadline) throw new Error('electron_test_lock_timeout');
      await sleep(pollMs);
    }

    held = true;
    const heartbeat = setInterval(() => {
      const now = new Date();
      fs.utimes(ownerFile, now, now).catch(() => {});
    }, heartbeatMs);
    heartbeat.unref();

    let released = false;
    return async () => {
      if (released) return;
      released = true;
      clearInterval(heartbeat);
      held = false;
      const owner = await readOwner();
      if (owner && owner.token === token) {
        await fs.rm(lockPath, { recursive: true, force: true });
      }
    };
  }

  return { acquire, isHeld: () => held };
}

/**
 * Pasang di tingkat berkas test. Lock dipegang di hook before/after (di luar timeout test), dan
 * acquire() yang dipanggil di dalam test menjadi re-entrant (langsung selesai, release-nya no-op).
 */
export function registerElectronTestLock({ lockPath = defaultElectronLockPath(), ...options } = {}) {
  const lock = createElectronTestLock({ lockPath, ...options });
  let releaseFile = null;

  before(async () => {
    releaseFile = await lock.acquire();
  });

  after(async () => {
    const release = releaseFile;
    releaseFile = null;
    if (release) await release();
  });

  return {
    lock,
    acquire: async () => (releaseFile ? async () => {} : lock.acquire()),
  };
}
