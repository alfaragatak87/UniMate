/*
 * Mengenali penyedia AI dari awalan dan pola karakter kunci. Murni dan lokal:
 * tidak ada panggilan jaringan, nilai kunci tidak disimpan, dicatat, atau dikembalikan.
 * Ini heuristik: format kunci bisa berubah, jadi pemanggil wajib menampilkan hasilnya untuk
 * dikonfirmasi dan menyediakan pilihan manual bila hasilnya null.
 */
const DETECTORS = Object.freeze([
  Object.freeze({ provider: 'nvidia', pattern: /^nvapi-[A-Za-z0-9_-]{20,}$/u }),
  Object.freeze({ provider: 'gemini', pattern: /^AIza[A-Za-z0-9_-]{30,}$/u }),
  // sk-ant- adalah kunci penyedia lain yang tidak didukung, bukan OpenAI.
  Object.freeze({ provider: 'openai', pattern: /^sk-(?!ant-)[A-Za-z0-9_-]{20,}$/u }),
]);

export function normalizeCredentialInput(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function detectCredentialProvider(value) {
  const normalized = normalizeCredentialInput(value);
  if (normalized.length === 0) return null;
  return DETECTORS.find(detector => detector.pattern.test(normalized))?.provider ?? null;
}
