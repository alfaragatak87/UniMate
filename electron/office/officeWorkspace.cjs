const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const contractsPromise = import('../../shared/office/officeContracts.mjs');

/*
 * Folder kerja sementara untuk membuka berkas Office di aplikasi bawaan komputer.
 *
 * - Semua berkas hanya ditulis di <userData>/office-workspace/<uuid>/ (renderer tidak pernah menentukan lokasi).
 * - Berkas asli di vault UniMate tidak disentuh; yang dibuka adalah salinan sementara ini.
 * - Perubahan dipantau lewat polling mtime+ukuran (tanpa dependensi); pemberitahuan dikirim setelah berkas
 *   stabil beberapa saat, karena Word menyimpan dengan menulis berkas sementara lalu mengganti nama.
 * - Salinan dihapus saat sesi ditutup, saat aplikasi keluar, dan seluruh sisa lama dibersihkan saat startup.
 * - Windows menolak menghapus berkas yang masih dipegang Office. Folder yang gagal dihapus dicatat dan dicoba lagi
 *   berkala selama aplikasi berjalan (begitu Office melepas berkas), dan sekali lagi singkat saat keluar.
 */

const WORKSPACE_DIRECTORY_NAME = 'office-workspace';
const MAX_OPEN_SESSIONS = 10;
const DEFAULT_POLL_INTERVAL_MS = 1000;
const DEFAULT_STABLE_MS = 1500;
const DEFAULT_READ_RETRY_DELAYS_MS = Object.freeze([0, 300, 700]);
const DEFAULT_CLEANUP_RETRY_INTERVAL_MS = 3000;
const DEFAULT_DISPOSE_RETRY_ATTEMPTS = 5;
const DEFAULT_DISPOSE_RETRY_DELAY_MS = 300;

// Kode galat sama dengan OFFICE_ERROR_CODES di shared/office/officeContracts.mjs (dicocokkan oleh tes).
const ERROR_CODES = Object.freeze({
  INVALID_REQUEST: 'invalid_request',
  FILE_TOO_LARGE: 'file_too_large',
  CONTENT_MISMATCH: 'content_mismatch',
  SESSION_NOT_FOUND: 'session_not_found',
  TOO_MANY_OPEN: 'too_many_open',
  OPEN_FAILED: 'open_failed',
  READ_FAILED: 'read_failed',
});

class OfficeWorkspaceError extends Error {
  constructor(code) {
    super(`Office workspace error: ${code}`);
    this.name = 'OfficeWorkspaceError';
    this.code = Object.values(ERROR_CODES).includes(code) ? code : ERROR_CODES.OPEN_FAILED;
  }
}

function sleep(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function createOfficeWorkspace(options = {}) {
  const {
    rootDirectory,
    openPath,
    onChanged = () => {},
    now = Date.now,
    randomUUID = crypto.randomUUID,
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    stableMs = DEFAULT_STABLE_MS,
    readRetryDelaysMs = DEFAULT_READ_RETRY_DELAYS_MS,
    maxOpenSessions = MAX_OPEN_SESSIONS,
    removeDirectoryImpl = directory => fs.rm(directory, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 }),
    cleanupRetryIntervalMs = DEFAULT_CLEANUP_RETRY_INTERVAL_MS,
    disposeRetryAttempts = DEFAULT_DISPOSE_RETRY_ATTEMPTS,
    disposeRetryDelayMs = DEFAULT_DISPOSE_RETRY_DELAY_MS,
  } = options;

  if (typeof rootDirectory !== 'string' || !path.isAbsolute(rootDirectory) || path.basename(rootDirectory) !== WORKSPACE_DIRECTORY_NAME) {
    throw new TypeError('Folder kerja Office tidak valid');
  }
  if (typeof openPath !== 'function') throw new TypeError('Fungsi membuka berkas tidak valid');

  const root = path.resolve(rootDirectory);
  const sessions = new Map();
  let initialized = false;

  // Folder yang gagal dihapus (biasanya karena Office masih memegang berkas) menunggu percobaan ulang berkala.
  const pendingRemovals = new Set();
  let cleanupTimer = null;
  let sweeping = false;

  async function tryRemove(directory) {
    try {
      await removeDirectoryImpl(directory);
      return true;
    } catch {
      return false;
    }
  }

  function stopCleanupTimer() {
    if (cleanupTimer !== null) clearInterval(cleanupTimer);
    cleanupTimer = null;
  }

  async function sweepPendingRemovals() {
    if (sweeping) return;
    sweeping = true;
    try {
      for (const directory of [...pendingRemovals]) {
        if (await tryRemove(directory)) pendingRemovals.delete(directory);
      }
    } finally {
      sweeping = false;
      if (pendingRemovals.size === 0) stopCleanupTimer();
    }
  }

  function scheduleCleanup() {
    if (cleanupTimer !== null || pendingRemovals.size === 0) return;
    cleanupTimer = setInterval(() => { void sweepPendingRemovals(); }, cleanupRetryIntervalMs);
    // Penghitung waktu ini tidak boleh menahan proses keluar.
    if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();
  }

  async function removeDirectory(directory) {
    if (await tryRemove(directory)) {
      pendingRemovals.delete(directory);
      return true;
    }
    pendingRemovals.add(directory);
    scheduleCleanup();
    return false;
  }

  function stopSession(session) {
    if (session.timer !== null) clearInterval(session.timer);
    session.timer = null;
  }

  async function pollSession(session) {
    if (session.polling) return;
    session.polling = true;
    try {
      const stat = await fs.stat(session.filePath);
      const signature = `${stat.mtimeMs}:${stat.size}`;
      if (signature === session.lastSignature) {
        session.pendingSignature = null;
        return;
      }
      const current = now();
      if (signature !== session.pendingSignature) {
        session.pendingSignature = signature;
        session.pendingSince = current;
        return;
      }
      if (current - session.pendingSince >= stableMs) {
        session.lastSignature = signature;
        session.pendingSignature = null;
        try {
          onChanged({ sessionId: session.id, fileName: session.fileName });
        } catch {
          // Pemberitahuan gagal tidak boleh menghentikan pemantauan.
        }
      }
    } catch {
      // Berkas sedang diganti (mis. Word menyimpan lewat rename): coba lagi pada putaran berikutnya.
    } finally {
      session.polling = false;
    }
  }

  async function readWithRetry(filePath, maxBytes) {
    for (const delay of readRetryDelaysMs) {
      if (delay > 0) await sleep(delay);
      try {
        const stat = await fs.stat(filePath);
        if (stat.size > maxBytes) throw new OfficeWorkspaceError(ERROR_CODES.FILE_TOO_LARGE);
        return new Uint8Array(await fs.readFile(filePath));
      } catch (error) {
        if (error instanceof OfficeWorkspaceError) throw error;
      }
    }
    throw new OfficeWorkspaceError(ERROR_CODES.READ_FAILED);
  }

  return Object.freeze({
    // Membuat folder kerja dan membuang sisa sesi lama (watcher tidak bertahan antar jalannya aplikasi).
    async initialize() {
      await fs.mkdir(root, { recursive: true });
      const entries = await fs.readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        await removeDirectory(path.join(root, entry.name));
      }
      initialized = true;
    },

    /*
     * value = hasil parseOfficeOpenRequest(...).value. Menulis salinan, membukanya di aplikasi bawaan, lalu memantau.
     * Mengembalikan { sessionId, fileName, kind }.
     */
    async openFile(value) {
      const contracts = await contractsPromise;
      const safeName = contracts.sanitizeOfficeFileName(value?.fileName);
      if (!initialized || safeName === null || safeName.fileName !== value.fileName || !(value.bytes instanceof Uint8Array)) {
        throw new OfficeWorkspaceError(ERROR_CODES.INVALID_REQUEST);
      }
      if (sessions.size >= maxOpenSessions) throw new OfficeWorkspaceError(ERROR_CODES.TOO_MANY_OPEN);

      const sessionId = randomUUID();
      const directory = path.join(root, sessionId);
      const filePath = path.join(directory, safeName.fileName);
      if (!isInside(root, directory) || !isInside(directory, filePath)) {
        throw new OfficeWorkspaceError(ERROR_CODES.INVALID_REQUEST);
      }

      try {
        await fs.mkdir(directory, { recursive: false });
        await fs.writeFile(filePath, value.bytes, { flag: 'wx', mode: 0o600 });
        const stat = await fs.stat(filePath);
        const failure = await openPath(filePath);
        if (typeof failure === 'string' && failure.length > 0) throw new OfficeWorkspaceError(ERROR_CODES.OPEN_FAILED);

        const session = {
          id: sessionId,
          directory,
          filePath,
          fileName: safeName.fileName,
          lastSignature: `${stat.mtimeMs}:${stat.size}`,
          pendingSignature: null,
          pendingSince: 0,
          polling: false,
          timer: null,
        };
        session.timer = setInterval(() => { void pollSession(session); }, pollIntervalMs);
        session.timer.unref?.();
        sessions.set(sessionId, session);
        return Object.freeze({ sessionId, fileName: safeName.fileName, kind: contracts.OFFICE_FORMATS[safeName.extension].kind });
      } catch (error) {
        await removeDirectory(directory);
        if (error instanceof OfficeWorkspaceError) throw error;
        throw new OfficeWorkspaceError(ERROR_CODES.OPEN_FAILED);
      }
    },

    // Membaca isi terbaru berkas sesi dan memvalidasinya lagi: isi yang rusak atau bukan Office tidak pernah dikembalikan.
    async readFile(sessionId) {
      const contracts = await contractsPromise;
      const session = sessions.get(sessionId);
      if (!session) throw new OfficeWorkspaceError(ERROR_CODES.SESSION_NOT_FOUND);

      const bytes = await readWithRetry(session.filePath, contracts.OFFICE_MAX_BYTES);
      const parsed = contracts.parseOfficeOpenRequest({
        schemaVersion: contracts.OFFICE_SCHEMA_VERSION,
        fileName: session.fileName,
        bytes,
      });
      if (!parsed.valid) {
        throw new OfficeWorkspaceError(parsed.code === ERROR_CODES.FILE_TOO_LARGE ? ERROR_CODES.FILE_TOO_LARGE : ERROR_CODES.CONTENT_MISMATCH);
      }
      return Object.freeze({ fileName: session.fileName, bytes });
    },

    async closeSession(sessionId) {
      const session = sessions.get(sessionId);
      if (!session) throw new OfficeWorkspaceError(ERROR_CODES.SESSION_NOT_FOUND);
      stopSession(session);
      sessions.delete(sessionId);
      // Bila Office masih memegang berkas, penghapusan gagal; dicatat dan dicoba lagi berkala (lihat removeDirectory).
      await removeDirectory(session.directory);
      return Object.freeze({ closed: true });
    },

    getOpenSessionCount() {
      return sessions.size;
    },

    // Jumlah folder sesi yang masih menunggu dihapus (terkunci oleh Office).
    getPendingRemovalCount() {
      return pendingRemovals.size;
    },

    async dispose() {
      const open = [...sessions.values()];
      sessions.clear();
      for (const session of open) {
        stopSession(session);
        await removeDirectory(session.directory);
      }
      // Percobaan akhir yang singkat; yang masih terkunci dibersihkan saat startup berikutnya.
      for (let attempt = 0; attempt < disposeRetryAttempts && pendingRemovals.size > 0; attempt += 1) {
        await sweepPendingRemovals();
        if (pendingRemovals.size > 0) await sleep(disposeRetryDelayMs);
      }
      stopCleanupTimer();
    },
  });
}

module.exports = {
  OfficeWorkspaceError,
  WORKSPACE_DIRECTORY_NAME,
  MAX_OPEN_SESSIONS,
  createOfficeWorkspace,
};
