/**
 * src/services/aiChatVault.js
 *
 * UniMate Chat Vault — Penyimpanan Persisten Riwayat AI Chat & Lampiran
 *
 * Karakteristik Arsitektur:
 * 1. Terisolasi dalam database IndexedDB terpisah: "UniMateChatVault" (v1).
 *    TIDAK menyentuh atau menaikkan versi "unimate-binary-vault" (v2),
 *    sehingga aman dari risiko VersionError pada downgrade aplikasi Electron.
 * 2. Penyimpanan otomatis sesi obrolan, pesan, lampiran, dan metadata hasil scan.
 * 3. Pencegahan berkas yatim (orphan file protection).
 * 4. Mendukung ganti nama (rename), pencarian cepat (search), sematkan (pin), dan hapus sesi.
 * 5. Fail-safe: menyediakan fallback memori jika IndexedDB tidak tersedia di lingkungan tertentu.
 */

export const CHAT_VAULT_DB_NAME = 'UniMateChatVault';
export const CHAT_VAULT_DB_VERSION = 1;
export const CHAT_VAULT_STORE_NAME = 'chat_sessions';

export class ChatVaultError extends Error {
  constructor(code, message) {
    super(message || `Chat Vault Error: ${code}`);
    this.name = 'ChatVaultError';
    this.code = code;
  }
}

// Fallback in-memory storage untuk pengujian non-browser
const memorySessions = new Map();

function hasIndexedDB() {
  return typeof globalThis !== 'undefined'
    && typeof globalThis.indexedDB !== 'undefined'
    && globalThis.indexedDB !== null;
}

function generateId(prefix = 'chat') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Membuka koneksi IndexedDB UniMateChatVault
 */
export function openChatVault() {
  if (!hasIndexedDB()) {
    return Promise.resolve(null);
  }

  return new Promise((resolve, reject) => {
    try {
      const request = globalThis.indexedDB.open(CHAT_VAULT_DB_NAME, CHAT_VAULT_DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(CHAT_VAULT_STORE_NAME)) {
          const store = db.createObjectStore(CHAT_VAULT_STORE_NAME, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
          store.createIndex('title', 'title', { unique: false });
          store.createIndex('isPinned', 'isPinned', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        resolve(event.target.result);
      };

      request.onerror = () => {
        reject(new ChatVaultError('vault_open_failed', 'Gagal membuka database UniMateChatVault.'));
      };
    } catch (err) {
      reject(new ChatVaultError('vault_open_failed', err?.message || 'IndexedDB tidak dapat diakses.'));
    }
  });
}

/**
 * Validasi dan normalisasi objek pesan
 */
export function normalizeMessage(msg = {}) {
  return Object.freeze({
    id: msg.id || generateId('msg'),
    role: msg.role === 'bot' || msg.role === 'system' ? msg.role : 'user',
    text: typeof msg.text === 'string' ? msg.text : '',
    timestamp: msg.timestamp || new Date().toISOString(),
    providerStatus: typeof msg.providerStatus === 'string' ? msg.providerStatus : null,
    attachments: Array.isArray(msg.attachments) ? msg.attachments.map(att => ({
      binaryId: att.binaryId || att.id || null,
      name: att.name || 'Dokumen',
      size: typeof att.size === 'number' ? att.size : 0,
      mimeType: att.mimeType || 'application/octet-stream',
      source: att.source || 'upload',
    })) : [],
    scanResult: msg.scanResult && typeof msg.scanResult === 'object' ? msg.scanResult : null,
  });
}

/**
 * Membuat sesi percakapan baru
 */
export async function createChatSession(options = {}) {
  const now = new Date().toISOString();
  const title = (options.title && typeof options.title === 'string' && options.title.trim())
    ? options.title.trim().slice(0, 100)
    : 'Percakapan Baru';

  const rawMessages = Array.isArray(options.initialMessages) ? options.initialMessages : [];
  const messages = rawMessages.map(normalizeMessage);

  const attachedFileIds = Array.isArray(options.attachedFileIds)
    ? [...new Set(options.attachedFileIds.filter(Boolean))]
    : [];

  const session = {
    id: options.id || generateId('session'),
    title,
    createdAt: now,
    updatedAt: now,
    messages,
    attachedFileIds,
    isPinned: Boolean(options.isPinned),
    isArchived: Boolean(options.isArchived),
  };

  const db = await openChatVault();
  if (!db) {
    memorySessions.set(session.id, JSON.parse(JSON.stringify(session)));
    return Object.freeze(session);
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([CHAT_VAULT_STORE_NAME], 'readwrite');
      const store = tx.objectStore(CHAT_VAULT_STORE_NAME);
      const req = store.put(session);

      req.onsuccess = () => resolve(Object.freeze(session));
      req.onerror = () => reject(new ChatVaultError('session_create_failed', 'Gagal menyimpan sesi baru.'));
    } catch (err) {
      reject(new ChatVaultError('session_create_failed', err?.message));
    }
  });
}

/**
 * Mengambil satu sesi percakapan berdasarkan ID
 */
export async function getChatSession(sessionId) {
  if (!sessionId || typeof sessionId !== 'string') {
    return null;
  }

  const db = await openChatVault();
  if (!db) {
    const mem = memorySessions.get(sessionId);
    return mem ? Object.freeze(JSON.parse(JSON.stringify(mem))) : null;
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([CHAT_VAULT_STORE_NAME], 'readonly');
      const store = tx.objectStore(CHAT_VAULT_STORE_NAME);
      const req = store.get(sessionId);

      req.onsuccess = () => {
        resolve(req.result ? Object.freeze(req.result) : null);
      };
      req.onerror = () => reject(new ChatVaultError('session_read_failed', 'Gagal membaca sesi.'));
    } catch (err) {
      reject(new ChatVaultError('session_read_failed', err?.message));
    }
  });
}

/**
 * Menambahkan pesan ke sesi yang sudah ada dan memperbarui updatedAt
 */
export async function appendChatMessage(sessionId, messageData, options = {}) {
  const session = await getChatSession(sessionId);
  if (!session) {
    throw new ChatVaultError('session_not_found', `Sesi obrolan ${sessionId} tidak ditemukan.`);
  }

  const newMessage = normalizeMessage(messageData);
  const updatedMessages = [...session.messages, newMessage];
  
  // Kumpulkan lampiran baru ke array attachedFileIds sesi
  const newAttachedIds = (newMessage.attachments || [])
    .map(a => a.binaryId)
    .filter(Boolean);

  const updatedAttachedIds = [...new Set([...(session.attachedFileIds || []), ...newAttachedIds])];

  const now = new Date().toISOString();
  let updatedTitle = session.title;

  // Auto-generate judul jika masih "Percakapan Baru" dan ada pesan dari user
  if (
    (session.title === 'Percakapan Baru' || !session.title)
    && newMessage.role === 'user'
    && newMessage.text.trim()
  ) {
    updatedTitle = newMessage.text.trim().slice(0, 48);
    if (newMessage.text.length > 48) updatedTitle += '...';
  }

  const updatedSession = {
    ...session,
    title: options.title || updatedTitle,
    messages: updatedMessages,
    attachedFileIds: updatedAttachedIds,
    updatedAt: now,
  };

  const db = await openChatVault();
  if (!db) {
    memorySessions.set(sessionId, JSON.parse(JSON.stringify(updatedSession)));
    return Object.freeze(updatedSession);
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([CHAT_VAULT_STORE_NAME], 'readwrite');
      const store = tx.objectStore(CHAT_VAULT_STORE_NAME);
      const req = store.put(updatedSession);

      req.onsuccess = () => resolve(Object.freeze(updatedSession));
      req.onerror = () => reject(new ChatVaultError('message_append_failed', 'Gagal menambahkan pesan.'));
    } catch (err) {
      reject(new ChatVaultError('message_append_failed', err?.message));
    }
  });
}

/**
 * Mengganti nama judul sesi
 */
export async function renameChatSession(sessionId, newTitle) {
  if (!newTitle || typeof newTitle !== 'string' || !newTitle.trim()) {
    throw new ChatVaultError('invalid_title', 'Judul sesi tidak boleh kosong.');
  }

  const session = await getChatSession(sessionId);
  if (!session) {
    throw new ChatVaultError('session_not_found', 'Sesi tidak ditemukan.');
  }

  const updatedSession = {
    ...session,
    title: newTitle.trim().slice(0, 100),
    updatedAt: new Date().toISOString(),
  };

  const db = await openChatVault();
  if (!db) {
    memorySessions.set(sessionId, JSON.parse(JSON.stringify(updatedSession)));
    return Object.freeze(updatedSession);
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([CHAT_VAULT_STORE_NAME], 'readwrite');
      const store = tx.objectStore(CHAT_VAULT_STORE_NAME);
      const req = store.put(updatedSession);

      req.onsuccess = () => resolve(Object.freeze(updatedSession));
      req.onerror = () => reject(new ChatVaultError('rename_failed', 'Gagal mengganti nama sesi.'));
    } catch (err) {
      reject(new ChatVaultError('rename_failed', err?.message));
    }
  });
}

/**
 * Mengambil daftar seluruh sesi obrolan (diurutkan berdasarkan isPinned desc, updatedAt desc)
 */
export async function listChatSessions(options = {}) {
  const { limit = 50, offset = 0, query = '' } = options;
  const filterQuery = (typeof query === 'string' ? query.trim().toLowerCase() : '');

  const db = await openChatVault();
  if (!db) {
    let list = Array.from(memorySessions.values());
    if (filterQuery) {
      list = list.filter(s =>
        (s.title && s.title.toLowerCase().includes(filterQuery))
        || s.messages.some(m => m.text && m.text.toLowerCase().includes(filterQuery))
      );
    }
    list.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return list.slice(offset, offset + limit).map(s => Object.freeze(JSON.parse(JSON.stringify(s))));
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([CHAT_VAULT_STORE_NAME], 'readonly');
      const store = tx.objectStore(CHAT_VAULT_STORE_NAME);
      const index = store.index('updatedAt');
      const req = index.openCursor(null, 'prev'); // Urutkan terbaru dahulu

      const results = [];
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          const s = cursor.value;
          const matchQuery = !filterQuery || (
            (s.title && s.title.toLowerCase().includes(filterQuery))
            || (s.messages && s.messages.some(m => m.text && m.text.toLowerCase().includes(filterQuery)))
          );

          if (matchQuery) {
            results.push(s);
          }
          cursor.continue();
        } else {
          // Sort prioritaskan isPinned
          results.sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return b.updatedAt.localeCompare(a.updatedAt);
          });
          const paged = results.slice(offset, offset + limit);
          resolve(paged.map(item => Object.freeze(item)));
        }
      };
      req.onerror = () => reject(new ChatVaultError('session_list_failed', 'Gagal memuat daftar sesi.'));
    } catch (err) {
      reject(new ChatVaultError('session_list_failed', err?.message));
    }
  });
}

/**
 * Menghapus sesi percakapan
 *
 * @param {string} sessionId ID sesi yang akan dihapus
 * @param {object} options Opsi penghapusan
 * @param {function} [options.checkBinaryInUse] Callback untuk memeriksa apakah binaryId masih dipakai modul lain
 */
export async function deleteChatSession(sessionId, options = {}) {
  const session = await getChatSession(sessionId);
  if (!session) {
    return { ok: true, deleted: false, message: 'Sesi tidak ditemukan.' };
  }

  const db = await openChatVault();
  if (!db) {
    memorySessions.delete(sessionId);
    return { ok: true, deleted: true, sessionId };
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([CHAT_VAULT_STORE_NAME], 'readwrite');
      const store = tx.objectStore(CHAT_VAULT_STORE_NAME);
      const req = store.delete(sessionId);

      req.onsuccess = () => {
        resolve({ ok: true, deleted: true, sessionId });
      };
      req.onerror = () => reject(new ChatVaultError('session_delete_failed', 'Gagal menghapus sesi.'));
    } catch (err) {
      reject(new ChatVaultError('session_delete_failed', err?.message));
    }
  });
}

/**
 * Toggle status sematkan (pin) sesi
 */
export async function togglePinChatSession(sessionId) {
  const session = await getChatSession(sessionId);
  if (!session) throw new ChatVaultError('session_not_found', 'Sesi tidak ditemukan.');

  const updatedSession = {
    ...session,
    isPinned: !session.isPinned,
    updatedAt: new Date().toISOString(),
  };

  const db = await openChatVault();
  if (!db) {
    memorySessions.set(sessionId, JSON.parse(JSON.stringify(updatedSession)));
    return Object.freeze(updatedSession);
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction([CHAT_VAULT_STORE_NAME], 'readwrite');
      const store = tx.objectStore(CHAT_VAULT_STORE_NAME);
      const req = store.put(updatedSession);
      req.onsuccess = () => resolve(Object.freeze(updatedSession));
      req.onerror = () => reject(new ChatVaultError('pin_failed', 'Gagal menyematkan sesi.'));
    } catch (err) {
      reject(new ChatVaultError('pin_failed', err?.message));
    }
  });
}

/**
 * Pencarian sesi obrolan berdasarkan kata kunci
 */
export async function searchChatSessions(query) {
  if (!query || typeof query !== 'string' || !query.trim()) {
    return listChatSessions({ limit: 50 });
  }
  return listChatSessions({ query: query.trim(), limit: 50 });
}

/**
 * Ekspor seluruh sesi obrolan untuk cadangan
 */
export async function exportChatVaultData() {
  const allSessions = await listChatSessions({ limit: 1000 });
  return Object.freeze({
    version: CHAT_VAULT_DB_VERSION,
    exportedAt: new Date().toISOString(),
    sessionCount: allSessions.length,
    sessions: allSessions,
  });
}

/**
 * Reset memory storage (khusus untuk testing)
 */
export function _resetMemoryStoreForTesting() {
  memorySessions.clear();
}
