/**
 * tests/ai-chat-vault.test.mjs
 *
 * Pengujian komprehensif untuk UniMate Chat Vault (Tahap 1):
 * 1. Inisialisasi dan pembuatan sesi obrolan baru.
 * 2. Penambahan pesan berurutan dan auto-generate title dari pesan pertama.
 * 3. Preservasi lampiran berkas dan pencegahan data yatim.
 * 4. Ganti nama sesi (rename) dan validasi input.
 * 5. Penyematan sesi (pin) dan prioritas urutan tampil.
 * 6. Pencarian kata kunci pada judul dan isi percakapan.
 * 7. Penghapusan sesi secara aman.
 * 8. Ekspor data cadangan chat vault.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createChatSession,
  getChatSession,
  listChatSessions,
  appendChatMessage,
  renameChatSession,
  deleteChatSession,
  togglePinChatSession,
  searchChatSessions,
  exportChatVaultData,
  ChatVaultError,
  _resetMemoryStoreForTesting,
} from '../src/services/aiChatVault.js';

test.beforeEach(() => {
  _resetMemoryStoreForTesting();
});

test('CHAT-VAULT.1: Membuat sesi obrolan baru dengan title default dan custom', async () => {
  const session1 = await createChatSession();
  assert.ok(session1.id.startsWith('session-'));
  assert.equal(session1.title, 'Percakapan Baru');
  assert.equal(session1.messages.length, 0);
  assert.equal(session1.isPinned, false);

  const session2 = await createChatSession({
    title: 'Diskusi Proyek AI',
    attachedFileIds: ['bin-doc-123'],
  });
  assert.equal(session2.title, 'Diskusi Proyek AI');
  assert.deepEqual(session2.attachedFileIds, ['bin-doc-123']);
});

test('CHAT-VAULT.2: Menambahkan pesan dan auto-generate title dari pesan pertama pengguna', async () => {
  const session = await createChatSession();

  // Tambah pesan user pertama
  const updated1 = await appendChatMessage(session.id, {
    role: 'user',
    text: 'Bagaimana cara menjadwalkan kuliah semester 5?',
  });

  assert.equal(updated1.messages.length, 1);
  assert.equal(updated1.messages[0].role, 'user');
  assert.equal(updated1.messages[0].text, 'Bagaimana cara menjadwalkan kuliah semester 5?');
  // Auto-generate title harus terbentuk
  assert.equal(updated1.title, 'Bagaimana cara menjadwalkan kuliah semester 5?');

  // Tambah balasan bot
  const updated2 = await appendChatMessage(session.id, {
    role: 'bot',
    text: 'Anda dapat mengunggah file KRS pada AI Scanner untuk memasukkan jadwal secara otomatis.',
    providerStatus: 'Gemini · Flash Lite · Rekomendasi UniMate',
  });

  assert.equal(updated2.messages.length, 2);
  assert.equal(updated2.messages[1].role, 'bot');
  assert.equal(updated2.messages[1].providerStatus, 'Gemini · Flash Lite · Rekomendasi UniMate');
  // Title tidak berubah saat bot membalas
  assert.equal(updated2.title, 'Bagaimana cara menjadwalkan kuliah semester 5?');
});

test('CHAT-VAULT.3: Preservasi lampiran dokumen pada pesan dan sesi', async () => {
  const session = await createChatSession();

  const msgWithAttachment = {
    role: 'user',
    text: 'Tolong ekstrak daftar mata kuliah dari berkas ini',
    attachments: [
      {
        binaryId: 'pdf-krs-bin-999',
        name: 'KRS_Widya_Gama.pdf',
        size: 154200,
        mimeType: 'application/pdf',
        source: 'scanner_upload',
      },
    ],
    scanResult: {
      documentType: 'KRS',
      coursesCount: 7,
      totalSks: 19,
    },
  };

  const updated = await appendChatMessage(session.id, msgWithAttachment);
  assert.equal(updated.messages[0].attachments.length, 1);
  assert.equal(updated.messages[0].attachments[0].binaryId, 'pdf-krs-bin-999');
  assert.equal(updated.messages[0].scanResult.coursesCount, 7);
  // attachedFileIds di level sesi otomatis terisi
  assert.ok(updated.attachedFileIds.includes('pdf-krs-bin-999'));
});

test('CHAT-VAULT.4: Mengganti nama judul sesi dan validasi penolakan judul kosong', async () => {
  const session = await createChatSession({ title: 'Judul Lama' });
  const renamed = await renameChatSession(session.id, 'Judul Baru yang Disunting');
  assert.equal(renamed.title, 'Judul Baru yang Disunting');

  // Tolak judul kosong
  await assert.rejects(
    () => renameChatSession(session.id, '   '),
    err => {
      assert.ok(err instanceof ChatVaultError);
      assert.equal(err.code, 'invalid_title');
      return true;
    }
  );
});

test('CHAT-VAULT.5: Menyematkan (pin) sesi dan prioritas urutan tampil', async () => {
  const s1 = await createChatSession({ title: 'Sesi Biasa 1' });
  const s2 = await createChatSession({ title: 'Sesi Penting 2' });

  // Pin sesi s1
  const pinned1 = await togglePinChatSession(s1.id);
  assert.equal(pinned1.isPinned, true);

  // List session: s1 harus paling atas meskipun s2 dibuat lebih baru
  const list = await listChatSessions();
  assert.equal(list[0].id, s1.id);
  assert.equal(list[0].isPinned, true);
  assert.equal(list[1].id, s2.id);

  // Unpin s1
  const unpinned = await togglePinChatSession(s1.id);
  assert.equal(unpinned.isPinned, false);
});

test('CHAT-VAULT.6: Pencarian sesi berdasarkan judul dan isi pesan percakapan', async () => {
  const s1 = await createChatSession({ title: 'Rencana Skripsi Bab 1' });
  await appendChatMessage(s1.id, { role: 'user', text: 'Saya butuh referensi arsitektur microservices.' });

  const s2 = await createChatSession({ title: 'Jadwal Kuliah Semester 5' });
  await appendChatMessage(s2.id, { role: 'user', text: 'Ada kuliah Pemrograman Web hari Rabu.' });

  // Cari berdasarkan judul
  const res1 = await searchChatSessions('Skripsi');
  assert.equal(res1.length, 1);
  assert.equal(res1[0].id, s1.id);

  // Cari berdasarkan kata di dalam pesan
  const res2 = await searchChatSessions('Pemrograman Web');
  assert.equal(res2.length, 1);
  assert.equal(res2[0].id, s2.id);

  // Cari yang tidak cocok
  const res3 = await searchChatSessions('Quantum Computing');
  assert.equal(res3.length, 0);
});

test('CHAT-VAULT.7: Penghapusan sesi obrolan', async () => {
  const session = await createChatSession({ title: 'Sesi Akan Dihapus' });
  const res = await deleteChatSession(session.id);
  assert.equal(res.ok, true);
  assert.equal(res.deleted, true);

  const check = await getChatSession(session.id);
  assert.equal(check, null);
});

test('CHAT-VAULT.8: Ekspor data cadangan obrolan lengkap', async () => {
  await createChatSession({ title: 'Sesi Cadangan 1' });
  await createChatSession({ title: 'Sesi Cadangan 2' });

  const backup = await exportChatVaultData();
  assert.equal(backup.version, 1);
  assert.equal(backup.sessionCount, 2);
  assert.ok(Array.isArray(backup.sessions));
  assert.ok(backup.exportedAt);
});
