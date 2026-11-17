import { AI_LIMITS } from '../../shared/ai/contracts.mjs';

/**
 * Menyusun riwayat percakapan yang dikirim ke AI sebagai konteks.
 * - Hanya pesan pengguna dan balasan AI yang sukses (balasan galat tidak dikirim).
 * - Dibatasi jumlah pesan dan panjang tiap pesan; yang terbaru dipertahankan.
 * - Entri pertama selalu dari pengguna agar urutan peran valid di semua provider.
 * Tidak mengubah `messages` masukan.
 */
export function buildChatHistory(messages, options = {}) {
  const {
    maxMessages = AI_LIMITS.CHAT_HISTORY_MESSAGES,
    maxCharacters = AI_LIMITS.CHAT_HISTORY_MESSAGE_CHARACTERS,
  } = options;
  if (!Array.isArray(messages)) return [];

  const entries = [];
  for (const message of messages) {
    const text = typeof message?.text === 'string' ? message.text.trim() : '';
    if (text.length === 0) continue;
    if (message.role === 'user') {
      entries.push({ role: 'user', content: text.slice(0, maxCharacters) });
    } else if (message.role === 'bot' && typeof message.providerStatus === 'string' && message.providerStatus.length > 0) {
      entries.push({ role: 'assistant', content: text.slice(0, maxCharacters) });
    }
  }

  const recent = entries.slice(-maxMessages);
  const firstUser = recent.findIndex(entry => entry.role === 'user');
  return firstUser === -1 ? [] : recent.slice(firstUser);
}
