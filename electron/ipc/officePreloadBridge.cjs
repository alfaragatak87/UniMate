// Nama kanal sama dengan OFFICE_IPC_CHANNELS di shared/office/officeContracts.mjs (dicocokkan oleh tes).
// Disalin di sini karena preload dibundel dan tidak boleh mengimpor berkas ESM bersama.
const OFFICE_IPC_CHANNELS = Object.freeze({
  OPEN: 'unimate:office:open',
  READ: 'unimate:office:read',
  CLOSE: 'unimate:office:close',
  CHANGED: 'unimate:office:changed',
});

const OFFICE_SCHEMA_VERSION = 1;

function createOfficePreloadBridge(options = {}) {
  const { ipcRenderer } = options;
  if (typeof ipcRenderer?.invoke !== 'function' || typeof ipcRenderer?.on !== 'function') {
    throw new TypeError('Bridge preload Office tidak valid');
  }
  return Object.freeze({
    openOfficeFile: ({ fileName, bytes } = {}) => ipcRenderer.invoke(OFFICE_IPC_CHANNELS.OPEN, {
      schemaVersion: OFFICE_SCHEMA_VERSION,
      fileName,
      bytes,
    }),
    readOfficeFile: sessionId => ipcRenderer.invoke(OFFICE_IPC_CHANNELS.READ, {
      schemaVersion: OFFICE_SCHEMA_VERSION,
      sessionId,
    }),
    closeOfficeSession: sessionId => ipcRenderer.invoke(OFFICE_IPC_CHANNELS.CLOSE, {
      schemaVersion: OFFICE_SCHEMA_VERSION,
      sessionId,
    }),
    // Hanya meneruskan dua string; renderer tidak menerima objek mentah dari proses utama.
    onOfficeFileChanged: callback => {
      if (typeof callback !== 'function') return () => {};
      const listener = (_event, payload) => {
        if (typeof payload?.sessionId !== 'string' || typeof payload?.fileName !== 'string') return;
        callback({ sessionId: payload.sessionId, fileName: payload.fileName });
      };
      ipcRenderer.on(OFFICE_IPC_CHANNELS.CHANGED, listener);
      return () => ipcRenderer.removeListener(OFFICE_IPC_CHANNELS.CHANGED, listener);
    },
  });
}

module.exports = { OFFICE_IPC_CHANNELS, createOfficePreloadBridge };
