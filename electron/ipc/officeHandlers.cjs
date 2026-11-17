const contractsPromise = import('../../shared/office/officeContracts.mjs');

// Nama kanal sama dengan OFFICE_IPC_CHANNELS di shared/office/officeContracts.mjs (dicocokkan oleh tes).
const OFFICE_IPC_CHANNELS = Object.freeze({
  OPEN: 'unimate:office:open',
  READ: 'unimate:office:read',
  CLOSE: 'unimate:office:close',
  CHANGED: 'unimate:office:changed',
});

function errorEnvelope(contracts, code) {
  const safeCode = Object.values(contracts.OFFICE_ERROR_CODES).includes(code) ? code : contracts.OFFICE_ERROR_CODES.OPEN_FAILED;
  return Object.freeze({
    ok: false,
    error: Object.freeze({ code: safeCode, message: contracts.OFFICE_ERROR_MESSAGES[safeCode] }),
  });
}

/*
 * Tiga kanal invoke: buka, baca, tutup. Setiap pemanggilan diperiksa pengirimnya (senderPolicy), divalidasi bentuknya,
 * dan hanya kode galat yang aman yang dikembalikan (tanpa path atau pesan sistem).
 */
function registerOfficeHandlers(options = {}) {
  const { ipcMain, senderPolicy, workspace } = options;
  if (typeof ipcMain?.handle !== 'function' || typeof ipcMain?.removeHandler !== 'function') {
    throw new TypeError('Registrar IPC Office tidak valid');
  }
  if (typeof senderPolicy?.assertTrusted !== 'function') throw new TypeError('Kebijakan pengirim IPC Office tidak valid');
  if (
    typeof workspace?.openFile !== 'function'
    || typeof workspace?.readFile !== 'function'
    || typeof workspace?.closeSession !== 'function'
  ) {
    throw new TypeError('Folder kerja Office tidak valid');
  }

  async function execute(event, request, run) {
    const contracts = await contractsPromise;
    try {
      senderPolicy.assertTrusted(event);
    } catch {
      return errorEnvelope(contracts, contracts.OFFICE_ERROR_CODES.SENDER_REJECTED);
    }
    try {
      return Object.freeze({ ok: true, response: await run(contracts, request) });
    } catch (error) {
      return errorEnvelope(contracts, error?.code);
    }
  }

  const invalid = contracts => Object.assign(new Error('invalid'), { code: contracts.OFFICE_ERROR_CODES.INVALID_REQUEST });

  ipcMain.handle(OFFICE_IPC_CHANNELS.OPEN, (event, request) => execute(event, request, async (contracts, value) => {
    const parsed = contracts.parseOfficeOpenRequest(value);
    if (!parsed.valid) throw Object.assign(new Error('rejected'), { code: parsed.code });
    return workspace.openFile(parsed.value);
  }));

  ipcMain.handle(OFFICE_IPC_CHANNELS.READ, (event, request) => execute(event, request, async (contracts, value) => {
    const parsed = contracts.parseOfficeSessionRequest(value);
    if (!parsed.valid) throw invalid(contracts);
    return workspace.readFile(parsed.value.sessionId);
  }));

  ipcMain.handle(OFFICE_IPC_CHANNELS.CLOSE, (event, request) => execute(event, request, async (contracts, value) => {
    const parsed = contracts.parseOfficeSessionRequest(value);
    if (!parsed.valid) throw invalid(contracts);
    return workspace.closeSession(parsed.value.sessionId);
  }));

  return Object.freeze({
    dispose() {
      ipcMain.removeHandler(OFFICE_IPC_CHANNELS.OPEN);
      ipcMain.removeHandler(OFFICE_IPC_CHANNELS.READ);
      ipcMain.removeHandler(OFFICE_IPC_CHANNELS.CLOSE);
    },
  });
}

module.exports = { OFFICE_IPC_CHANNELS, registerOfficeHandlers };
