import { parseLocalDate, resolveTaskColumn } from './taskBoard.js';

/*
 * Pengingat tenggat lokal: menentukan pengingat mana yang jatuh tempo sekarang dari daftar tugas. Fungsi murni,
 * diuji tanpa DOM (tests/deadline-reminders.test.mjs). Pengiriman notifikasi ada di hooks/useDeadlineReminders.js.
 */

// Jarak pengingat sebelum tenggat (hari). Kunci juga dipakai sebagai label di Pengaturan.
export const REMINDER_OFFSETS = Object.freeze({ 'H-3': 3, 'H-1': 1, 'Hari H': 0 });
export const DEFAULT_REMINDER_SETTINGS = Object.freeze({ enabled: true, offsets: Object.freeze(['H-1', 'Hari H']), time: '07:00' });
// Kunci terkirim untuk tenggat yang sudah lewat lebih dari ini dibuang, supaya localStorage tidak terus membesar.
const SENT_RETENTION_DAYS = 7;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const dayNumber = date => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY);

/** Pengaturan tersimpan yang rusak atau tidak lengkap diganti nilai bawaan per isian. */
export function normalizeReminderSettings(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  const offsets = Array.isArray(value.offsets)
    ? Object.keys(REMINDER_OFFSETS).filter(key => value.offsets.includes(key))
    : [...DEFAULT_REMINDER_SETTINGS.offsets];
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : DEFAULT_REMINDER_SETTINGS.enabled,
    offsets,
    time: typeof value.time === 'string' && TIME_PATTERN.test(value.time) ? value.time : DEFAULT_REMINDER_SETTINGS.time,
  };
}

function reminderText(offset, title) {
  if (offset === 'Hari H') return { title: 'Tenggat hari ini', body: title };
  if (offset === 'H-1') return { title: 'Tenggat besok', body: title };
  return { title: `Tenggat ${REMINDER_OFFSETS[offset]} hari lagi`, body: title };
}

/*
 * Input: tasks (college_tasks), now (Date), settings (dinormalisasi), sent (array kunci yang sudah dikirim).
 * Output: pengingat yang harus dikirim sekarang: [{ key, taskId, offset, title, body }].
 * Pengingat dikirim pada hari pengingat itu setelah jam kirim; hari yang terlewat (aplikasi tertutup) tidak disusulkan
 * supaya tidak membanjiri notifikasi. Tugas selesai, berkas, dan tenggat tidak valid diabaikan.
 */
export function dueReminders({ tasks, now = new Date(), settings, sent = [] }) {
  const config = normalizeReminderSettings(settings);
  if (!config.enabled || config.offsets.length === 0 || !Array.isArray(tasks)) return [];
  const [hours, minutes] = config.time.split(':').map(Number);
  if (now.getHours() * 60 + now.getMinutes() < hours * 60 + minutes) return [];
  const today = dayNumber(now);
  const sentKeys = new Set(sent);
  const result = [];
  for (const task of tasks) {
    if (!task || typeof task !== 'object' || task.type === 'file' || resolveTaskColumn(task) === 'done') continue;
    const deadline = parseLocalDate(task.deadline);
    if (!deadline) continue;
    for (const offset of config.offsets) {
      if (dayNumber(deadline) - REMINDER_OFFSETS[offset] !== today) continue;
      const key = `${task.id}|${task.deadline}|${offset}`;
      if (sentKeys.has(key)) continue;
      const title = String(task.title || 'Tugas tanpa judul');
      result.push({ key, taskId: task.id, offset, ...reminderText(offset, title) });
    }
  }
  return result;
}

/** Buang kunci terkirim yang tenggatnya sudah lama lewat atau formatnya asing. */
export function pruneSentReminders(sent, now = new Date()) {
  if (!Array.isArray(sent)) return [];
  const oldest = dayNumber(now) - SENT_RETENTION_DAYS;
  return sent.filter(key => {
    if (typeof key !== 'string') return false;
    const deadline = parseLocalDate(key.split('|')[1]);
    return deadline !== null && dayNumber(deadline) >= oldest;
  });
}
