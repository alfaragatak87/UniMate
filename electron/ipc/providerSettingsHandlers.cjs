const nvidiaAdapterModule = import('../../gateway/ai/providers/nvidiaProviderAdapter.mjs');
const transportModule = import('../../gateway/ai/providers/providerHttpTransport.mjs');

/*
 * IPC pengaturan provider AI dan "Test koneksi".
 * - Test koneksi HANYA berjalan karena klik pengguna di Settings; tidak ada pemanggilan otomatis.
 * - Kunci diambil di proses main lewat credentialService.withCredential dan tidak pernah dikirim
 *   ke renderer. Yang kembali hanya daftar ID model atau kode error yang aman.
 */
const PROVIDER_SETTINGS_IPC_CHANNELS = Object.freeze({
  SETTINGS: 'unimate:ai:provider-settings',
  TEST: 'unimate:ai:provider-test',
});

const SETTINGS_VERSION = 1;
const TESTABLE_PROVIDERS = Object.freeze(['nvidia']);

const ERROR_MESSAGES = Object.freeze({
  invalid_request: 'Permintaan pengaturan provider AI tidak valid.',
  ipc_sender_rejected: 'Pengirim IPC tidak diizinkan.',
  storage_unavailable: 'Pengaturan provider AI tidak dapat disimpan.',
  credential_missing: 'Kunci API belum diisi.',
  auth_failed: 'Kunci API ditolak provider.',
  rate_limited: 'Provider membatasi permintaan. Coba lagi setelah jeda.',
  timeout: 'Provider tidak merespons dalam batas waktu.',
  network_error: 'Tidak dapat terhubung ke provider. Periksa koneksi internet.',
  invalid_response: 'Jawaban provider tidak dikenali.',
  operation_failed: 'Test koneksi gagal.',
});

const PROVIDER_ERROR_TO_TEST_ERROR = Object.freeze({
  provider_auth_failed: 'auth_failed',
  provider_rate_limited: 'rate_limited',
  provider_quota_exceeded: 'rate_limited',
  provider_timeout: 'timeout',
  provider_network_error: 'network_error',
  provider_invalid_response: 'invalid_response',
});

function errorEnvelope(code) {
  const safeCode = Object.hasOwn(ERROR_MESSAGES, code) ? code : 'operation_failed';
  return Object.freeze({ ok: false, error: Object.freeze({ code: safeCode, message: ERROR_MESSAGES[safeCode] }) });
}

function exactKeys(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every(key => actual.includes(key));
}

async function defaultListModels({ credential }) {
  const [{ listNvidiaModels }, { createProviderHttpTransport }] = await Promise.all([
    nvidiaAdapterModule,
    transportModule,
  ]);
  return listNvidiaModels({ transport: createProviderHttpTransport(), credential, timeoutMs: 15_000 });
}

function registerProviderSettingsHandlers(options = {}) {
  const {
    ipcMain,
    senderPolicy,
    settingsStore,
    credentialService,
    listModels = defaultListModels,
  } = options;
  if (typeof ipcMain?.handle !== 'function' || typeof ipcMain?.removeHandler !== 'function') {
    throw new TypeError('Registrar IPC pengaturan provider tidak valid');
  }
  if (typeof senderPolicy?.assertTrusted !== 'function') throw new TypeError('Policy IPC pengaturan provider tidak valid');
  if (typeof settingsStore?.getStatus !== 'function' || typeof settingsStore?.update !== 'function') {
    throw new TypeError('Store pengaturan provider tidak valid');
  }
  if (typeof credentialService?.withCredential !== 'function') throw new TypeError('Credential service tidak valid');
  if (typeof listModels !== 'function') throw new TypeError('Pengambil daftar model tidak valid');

  ipcMain.handle(PROVIDER_SETTINGS_IPC_CHANNELS.SETTINGS, async (event, request) => {
    try {
      senderPolicy.assertTrusted(event);
    } catch {
      return errorEnvelope('ipc_sender_rejected');
    }
    if (exactKeys(request, ['schemaVersion', 'operation']) && request.schemaVersion === SETTINGS_VERSION
      && request.operation === 'status') {
      return Object.freeze({ ok: true, response: settingsStore.getStatus() });
    }
    if (
      exactKeys(request, ['schemaVersion', 'operation', 'nvidiaModel'])
      && request.schemaVersion === SETTINGS_VERSION
      && request.operation === 'update'
      && typeof request.nvidiaModel === 'string'
    ) {
      try {
        return Object.freeze({ ok: true, response: await settingsStore.update(request.nvidiaModel) });
      } catch (error) {
        return errorEnvelope(error?.code);
      }
    }
    return errorEnvelope('invalid_request');
  });

  ipcMain.handle(PROVIDER_SETTINGS_IPC_CHANNELS.TEST, async (event, request) => {
    try {
      senderPolicy.assertTrusted(event);
    } catch {
      return errorEnvelope('ipc_sender_rejected');
    }
    if (
      !exactKeys(request, ['schemaVersion', 'provider'])
      || request.schemaVersion !== SETTINGS_VERSION
      || !TESTABLE_PROVIDERS.includes(request.provider)
    ) {
      return errorEnvelope('invalid_request');
    }
    let envelope;
    try {
      envelope = await credentialService.withCredential(request.provider, async credential => {
        try {
          return Object.freeze({ ok: true, models: await listModels({ provider: request.provider, credential }) });
        } catch (error) {
          return Object.freeze({ ok: false, code: PROVIDER_ERROR_TO_TEST_ERROR[error?.code] ?? 'operation_failed' });
        }
      });
    } catch (error) {
      return errorEnvelope(error?.code === 'credential_missing' ? 'credential_missing' : 'operation_failed');
    }
    if (envelope?.ok !== true) return errorEnvelope(envelope?.code);
    if (!Array.isArray(envelope.models) || envelope.models.some(id => typeof id !== 'string')) {
      return errorEnvelope('invalid_response');
    }
    return Object.freeze({
      ok: true,
      response: Object.freeze({ provider: request.provider, models: Object.freeze([...envelope.models]) }),
    });
  });

  return Object.freeze({
    dispose() {
      ipcMain.removeHandler(PROVIDER_SETTINGS_IPC_CHANNELS.SETTINGS);
      ipcMain.removeHandler(PROVIDER_SETTINGS_IPC_CHANNELS.TEST);
    },
  });
}

module.exports = {
  PROVIDER_SETTINGS_IPC_CHANNELS,
  registerProviderSettingsHandlers,
};
