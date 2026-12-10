import assert from 'node:assert/strict';
import test from 'node:test';
import { dueReminders, normalizeReminderSettings, pruneSentReminders } from '../src/utils/deadlineReminders.js';

// Kamis, 10 Desember 2026 (tanggal sintetis), jam tertentu.
const at = (hours, minutes = 0) => new Date(2026, 11, 10, hours, minutes);
const TASKS = [
  { id: 1, title: 'Makalah sintetis', deadline: '2026-12-11', status: 'todo', done: false },
  { id: 2, title: 'Kuis sintetis', deadline: '2026-12-10', status: 'todo', done: false },
  { id: 3, title: 'Laporan sintetis', deadline: '2026-12-13', status: 'todo', done: false },
  { id: 4, title: 'Sudah selesai', deadline: '2026-12-10', status: 'done', done: true },
  { id: 5, title: 'Berkas', deadline: '2026-12-10', type: 'file' },
  { id: 6, title: 'Tanpa tenggat', deadline: '' },
];
const ALL = { enabled: true, offsets: ['H-3', 'H-1', 'Hari H'], time: '07:00' };

test('pengaturan rusak diganti bawaan; offset asing dibuang', () => {
  assert.deepEqual(normalizeReminderSettings(null), { enabled: true, offsets: ['H-1', 'Hari H'], time: '07:00' });
  assert.deepEqual(normalizeReminderSettings({ enabled: 'ya', offsets: ['H-3', 'H-9'], time: '25:00' }), { enabled: true, offsets: ['H-3'], time: '07:00' });
});

test('sebelum jam kirim belum ada pengingat', () => {
  assert.deepEqual(dueReminders({ tasks: TASKS, now: at(6, 59), settings: ALL }), []);
});

test('setelah jam kirim: H-3, H-1, dan Hari H yang jatuh hari ini; tugas selesai, berkas, tanpa tenggat dilewati', () => {
  const result = dueReminders({ tasks: TASKS, now: at(7, 0), settings: ALL });
  assert.deepEqual(result.map(r => [r.taskId, r.offset, r.title]), [
    [1, 'H-1', 'Tenggat besok'],
    [2, 'Hari H', 'Tenggat hari ini'],
    [3, 'H-3', 'Tenggat 3 hari lagi'],
  ]);
  assert.equal(result[0].body, 'Makalah sintetis');
  assert.equal(result[0].key, '1|2026-12-11|H-1');
});

test('pengingat yang sudah terkirim tidak diulang; dimatikan berarti kosong', () => {
  const sent = ['1|2026-12-11|H-1', '2|2026-12-10|Hari H'];
  assert.deepEqual(dueReminders({ tasks: TASKS, now: at(9), settings: ALL, sent }).map(r => r.taskId), [3]);
  assert.deepEqual(dueReminders({ tasks: TASKS, now: at(9), settings: { ...ALL, enabled: false } }), []);
  assert.deepEqual(dueReminders({ tasks: TASKS, now: at(9), settings: { ...ALL, offsets: [] } }), []);
});

test('hanya offset yang dipilih yang dikirim', () => {
  const result = dueReminders({ tasks: TASKS, now: at(8), settings: { ...ALL, offsets: ['Hari H'] } });
  assert.deepEqual(result.map(r => r.taskId), [2]);
});

test('pruneSentReminders membuang kunci lama dan rusak', () => {
  const kept = pruneSentReminders(['1|2026-12-11|H-1', '9|2026-11-01|H-1', 'rusak', 42], at(9));
  assert.deepEqual(kept, ['1|2026-12-11|H-1']);
  assert.deepEqual(pruneSentReminders(null), []);
});
