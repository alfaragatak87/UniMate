const fs = require('node:fs/promises');
const path = require('node:path');

const catalogModule = import('../../shared/ai/modelCatalog.mjs');

/*
 * Pengaturan provider AI yang dapat diubah pengguna di Settings.
 * Saat ini hanya ID model NVIDIA yang dikirim ke API (bukan kunci; kunci tetap di SafeStorage).
 * Berkas rusak atau hilang tidak memblokir aplikasi: nilai bawaan dipakai dan statusnya dilaporkan.
 */
const PROVIDER_SETTINGS_SCHEMA_VERSION = 1;
const PROVIDER_SETTINGS_FILE_NAME = 'ai-provider-settings.v1.json';
const MAX_SETTINGS_BYTES = 4 * 1024;

class AIProviderSettingsError extends Error {
  constructor(code) {
    super('Pengaturan provider AI tidak dapat diproses.');
    this.name = 'AIProviderSettingsError';
    this.code = ['invalid_request', 'storage_unavailable'].includes(code) ? code : 'storage_unavailable';
  }
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function createAIProviderSettingsStore(options = {}) {
  const { directoryPath } = options;
  if (typeof directoryPath !== 'string' || !path.isAbsolute(directoryPath)) {
    throw new TypeError('Lokasi pengaturan provider AI tidak valid');
  }
  const filePath = path.join(directoryPath, PROVIDER_SETTINGS_FILE_NAME);

  let catalog = null;
  let nvidiaModel = null;
  let storage = 'missing';
  let writeQueue = Promise.resolve();

  async function ensureCatalog() {
    if (catalog === null) catalog = await catalogModule;
    return catalog;
  }

  function isValidState(value, isValidRemoteModelId) {
    return isPlainObject(value)
      && Object.keys(value).length === 2
      && value.schemaVersion === PROVIDER_SETTINGS_SCHEMA_VERSION
      && isValidRemoteModelId(value.nvidiaModel);
  }

  async function load() {
    const { NVIDIA_DEFAULT_REMOTE_MODEL, isValidRemoteModelId } = await ensureCatalog();
    nvidiaModel = NVIDIA_DEFAULT_REMOTE_MODEL;
    let raw;
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile() || stat.size > MAX_SETTINGS_BYTES) {
        storage = 'corrupt';
        return getStatus();
      }
      raw = await fs.readFile(filePath, 'utf8');
    } catch (error) {
      storage = error?.code === 'ENOENT' ? 'missing' : 'corrupt';
      return getStatus();
    }
    try {
      const parsed = JSON.parse(raw);
      if (!isValidState(parsed, isValidRemoteModelId)) throw new Error('invalid');
      nvidiaModel = parsed.nvidiaModel;
      storage = 'ready';
    } catch {
      storage = 'corrupt';
    }
    return getStatus();
  }

  function getNvidiaModel() {
    if (nvidiaModel === null) throw new AIProviderSettingsError('storage_unavailable');
    return nvidiaModel;
  }

  function getStatus() {
    return Object.freeze({
      schemaVersion: PROVIDER_SETTINGS_SCHEMA_VERSION,
      storage,
      nvidiaModel,
      defaultNvidiaModel: catalog?.NVIDIA_DEFAULT_REMOTE_MODEL ?? null,
    });
  }

  function update(value) {
    const operation = async () => {
      const { isValidRemoteModelId } = await ensureCatalog();
      if (!isValidRemoteModelId(value)) throw new AIProviderSettingsError('invalid_request');
      const state = { schemaVersion: PROVIDER_SETTINGS_SCHEMA_VERSION, nvidiaModel: value };
      const tempPath = `${filePath}.${process.pid}.tmp`;
      try {
        await fs.mkdir(directoryPath, { recursive: true });
        await fs.writeFile(tempPath, `${JSON.stringify(state)}\n`, { encoding: 'utf8', mode: 0o600 });
        await fs.rename(tempPath, filePath);
      } catch {
        await fs.rm(tempPath, { force: true }).catch(() => {});
        throw new AIProviderSettingsError('storage_unavailable');
      }
      nvidiaModel = value;
      storage = 'ready';
      return getStatus();
    };
    const pending = writeQueue.then(operation, operation);
    writeQueue = pending.catch(() => undefined);
    return pending;
  }

  return Object.freeze({ load, getNvidiaModel, getStatus, update });
}

module.exports = {
  AIProviderSettingsError,
  PROVIDER_SETTINGS_FILE_NAME,
  PROVIDER_SETTINGS_SCHEMA_VERSION,
  createAIProviderSettingsStore,
};
