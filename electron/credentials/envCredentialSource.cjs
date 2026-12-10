const fs = require('node:fs/promises');
const path = require('node:path');

/*
 * Sumber kunci cadangan untuk DEVELOPMENT: membaca .env di root proyek dari proses main.
 * - Hanya aktif bila aplikasi belum dipaketkan (diputuskan pemanggil lewat `enabled`).
 * - Hanya dipakai credentialService bila slot SafeStorage kosong.
 * - Hanya tiga nama variabel yang dikenali; awalan VITE_ sengaja tidak dibaca.
 * - Nilai tidak pernah dicatat, disimpan, atau dikirim ke renderer.
 * - Tanpa dotenv: parser kecil untuk baris KEY=VALUE.
 */
const ENV_KEYS_BY_PROVIDER = Object.freeze({
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  nvidia: 'NVIDIA_API_KEY',
});
const ALLOWED_KEYS = Object.freeze(new Set(Object.values(ENV_KEYS_BY_PROVIDER)));
const MAX_ENV_BYTES = 64 * 1024;

function unquote(value) {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' || first === "'") && first === last) return value.slice(1, -1);
  }
  return value;
}

function parseEnvText(text) {
  const values = new Map();
  for (const rawLine of text.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    const withoutExport = line.startsWith('export ') ? line.slice(7).trim() : line;
    const separator = withoutExport.indexOf('=');
    if (separator < 1) continue;
    const key = withoutExport.slice(0, separator).trim();
    if (!ALLOWED_KEYS.has(key)) continue;
    const value = unquote(withoutExport.slice(separator + 1).trim()).trim();
    if (value.length > 0) values.set(key, value);
  }
  return values;
}

function createEnvCredentialSource(options = {}) {
  const { filePath, enabled = false } = options;
  if (typeof enabled !== 'boolean') throw new TypeError('Status sumber .env tidak valid');
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
    throw new TypeError('Lokasi .env tidak valid');
  }

  return Object.freeze({
    async read(provider) {
      if (!enabled || !Object.hasOwn(ENV_KEYS_BY_PROVIDER, provider)) return null;
      let handle;
      try {
        handle = await fs.open(filePath, 'r');
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > MAX_ENV_BYTES) return null;
        const text = await handle.readFile({ encoding: 'utf8' });
        return parseEnvText(text).get(ENV_KEYS_BY_PROVIDER[provider]) ?? null;
      } catch {
        return null;
      } finally {
        await handle?.close().catch(() => {});
      }
    },
  });
}

module.exports = {
  ENV_KEYS_BY_PROVIDER,
  createEnvCredentialSource,
  parseEnvText,
};
