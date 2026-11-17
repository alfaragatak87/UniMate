import { isValidRemoteModelId } from '../../shared/ai/modelCatalog.mjs';

/*
 * Klien renderer untuk pengaturan provider AI (ID model NVIDIA) dan "Test koneksi".
 * - Kunci API tidak pernah lewat sini; hanya ID model dan daftar model yang kembali dari Electron.
 * - Test koneksi hanya dipanggil dari tombol di Settings.
 * - Di Web/PWA (tanpa window.electronAPI) semua operasi gagal dengan kode desktop_required.
 */
const SAFE_ERROR_MESSAGES = Object.freeze({
  desktop_required: 'Pengaturan AI hanya tersedia di aplikasi desktop UniMate.',
  invalid_request: 'ID model tidak valid. Gunakan format namespace/nama, misalnya nvidia/nama-model.',
  ipc_sender_rejected: 'Permintaan ditolak oleh aplikasi.',
  storage_unavailable: 'Pengaturan provider AI tidak dapat disimpan.',
  credential_missing: 'Kunci API belum diisi.',
  auth_failed: 'Kunci API ditolak provider.',
  rate_limited: 'Provider membatasi permintaan. Coba lagi setelah jeda.',
  timeout: 'Provider tidak merespons dalam batas waktu.',
  network_error: 'Tidak dapat terhubung ke provider. Periksa koneksi internet.',
  invalid_response: 'Jawaban tidak dikenali.',
  operation_failed: 'Operasi gagal.',
});

export class AIProviderSettingsClientError extends Error {
  constructor(code) {
    const safeCode = Object.hasOwn(SAFE_ERROR_MESSAGES, code) ? code : 'operation_failed';
    super(SAFE_ERROR_MESSAGES[safeCode]);
    this.name = 'AIProviderSettingsClientError';
    this.code = safeCode;
  }
}

function unwrap(envelope) {
  if (envelope === null || typeof envelope !== 'object' || typeof envelope.ok !== 'boolean') {
    throw new AIProviderSettingsClientError('invalid_response');
  }
  if (envelope.ok !== true) throw new AIProviderSettingsClientError(envelope.error?.code);
  return envelope.response;
}

function assertStatus(response) {
  if (
    response === null
    || typeof response !== 'object'
    || response.schemaVersion !== 1
    || !['ready', 'missing', 'corrupt'].includes(response.storage)
    || !isValidRemoteModelId(response.nvidiaModel)
    || !isValidRemoteModelId(response.defaultNvidiaModel)
  ) {
    throw new AIProviderSettingsClientError('invalid_response');
  }
  return Object.freeze({
    storage: response.storage,
    nvidiaModel: response.nvidiaModel,
    defaultNvidiaModel: response.defaultNvidiaModel,
  });
}

export function createAIProviderSettingsClient(options = {}) {
  const getBridge = options.getBridge ?? (() => globalThis.window?.electronAPI);

  function bridgeMethod(name) {
    const bridge = getBridge();
    if (typeof bridge?.[name] !== 'function') throw new AIProviderSettingsClientError('desktop_required');
    return bridge[name].bind(bridge);
  }

  async function call(name, ...args) {
    const method = bridgeMethod(name);
    let envelope;
    try {
      envelope = await method(...args);
    } catch {
      throw new AIProviderSettingsClientError('operation_failed');
    }
    return unwrap(envelope);
  }

  return Object.freeze({
    isAvailable() {
      return typeof getBridge()?.getAIProviderSettings === 'function';
    },

    async getStatus() {
      return assertStatus(await call('getAIProviderSettings'));
    },

    async updateNvidiaModel(modelId) {
      const value = typeof modelId === 'string' ? modelId.trim() : '';
      if (!isValidRemoteModelId(value)) throw new AIProviderSettingsClientError('invalid_request');
      return assertStatus(await call('updateAIProviderSettings', value));
    },

    async testConnection(provider = 'nvidia') {
      if (provider !== 'nvidia') throw new AIProviderSettingsClientError('invalid_request');
      const response = await call('testAIProviderConnection', provider);
      if (
        response?.provider !== provider
        || !Array.isArray(response.models)
        || response.models.some(id => typeof id !== 'string' || id.length === 0 || id.length > 128)
      ) {
        throw new AIProviderSettingsClientError('invalid_response');
      }
      return Object.freeze([...response.models]);
    },
  });
}

export const aiProviderSettingsClient = createAIProviderSettingsClient();
