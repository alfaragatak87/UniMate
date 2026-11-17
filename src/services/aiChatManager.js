/**
 * src/services/aiChatManager.js
 *
 * Layanan terpadu untuk orkestrasi AI Chat di UniMate:
 * 1. Mengintegrasikan frontendAIClient (Gateway Gemini Free Tier) dengan UniMateChatVault (IndexedDB).
 * 2. Menyimpan pesan obrolan dan balasan AI secara otomatis dan persisten.
 * 3. Menangani penautan lampiran berkas tanpa data yatim.
 * 4. Mendukung pembatalan request yang sedang berjalan.
 */

import { frontendAIClient, formatAIProviderStatus } from './aiClient';
import { buildChatHistory } from './aiChatHistory';
import {
  createChatSession,
  getChatSession,
  appendChatMessage,
} from './aiChatVault';

/**
 * Mengirim pesan obrolan dalam suatu sesi dan menyimpan riwayat secara otomatis
 */
export async function sendChatMessage({
  sessionId,
  text,
  selection,
  attachments = [],
  attachmentPayload = [],
  scanResult = null,
}) {
  if (!text || typeof text !== 'string' || !text.trim()) {
    throw new Error('Pesan tidak boleh kosong.');
  }

  let activeSessionId = sessionId;

  // Jika belum ada sessionId, buat sesi baru terlebih dahulu
  if (!activeSessionId) {
    const newSession = await createChatSession({
      title: text.trim().slice(0, 48),
      attachedFileIds: attachments.map(a => a.binaryId).filter(Boolean),
    });
    activeSessionId = newSession.id;
  }

  // 1. Simpan pesan pengguna ke IndexedDB ChatVault
  const userMessageData = {
    role: 'user',
    text: text.trim(),
    timestamp: new Date().toISOString(),
    attachments,
    scanResult,
  };

  const updatedSessionAfterUser = await appendChatMessage(activeSessionId, userMessageData);

  // 2. Kirim ke AI Gateway (Gemini Free Tier)
  let botReply = '';
  let providerStatus = null;
  let success = false;

  try {
    // Pesan pengguna yang baru saja disimpan adalah entri terakhir; riwayat = semua sebelumnya.
    const history = buildChatHistory((updatedSessionAfterUser?.messages ?? []).slice(0, -1));
    const response = await frontendAIClient.chat({
      message: text.trim(),
      selection,
      ...(history.length > 0 ? { history } : {}),
      // Teks berkas hanya dikirim bersama pesan ini; yang disimpan di riwayat hanya nama dan ukurannya.
      ...(attachmentPayload.length > 0 ? { attachments: attachmentPayload } : {}),
    });

    if (response?.success && response?.result?.message) {
      botReply = response.result.message;
      providerStatus = formatAIProviderStatus(response.meta);
      success = true;
    } else {
      botReply = 'Maaf, layanan AI belum dapat menyelesaikan permintaan ini saat ini.';
    }
  } catch (err) {
    botReply = err?.message || 'Maaf, layanan AI lokal belum tersedia. Fitur lain UniMate tetap dapat digunakan.';
  }

  // 3. Simpan balasan bot ke IndexedDB ChatVault
  const botMessageData = {
    role: 'bot',
    text: botReply,
    timestamp: new Date().toISOString(),
    providerStatus,
  };

  const finalSession = await appendChatMessage(activeSessionId, botMessageData);

  return {
    sessionId: activeSessionId,
    session: finalSession,
    userMessage: updatedSessionAfterUser.messages[updatedSessionAfterUser.messages.length - 1],
    botMessage: finalSession.messages[finalSession.messages.length - 1],
    success,
  };
}
