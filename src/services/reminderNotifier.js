import { normalizeReminderSettings, pruneSentReminders } from '../utils/deadlineReminders.js';

/*
 * Penyimpanan pengaturan pengingat dan pengiriman notifikasi. Dibaca langsung dari localStorage (bukan state React),
 * supaya perubahan di Pengaturan langsung dipakai penjadwal di Layout tanpa sinkronisasi antar komponen.
 * Notifikasi memakai Web Notification API (jalan di Electron dan browser/PWA); bila izin tidak ada, pemanggil
 * memakai pemberitahuan di dalam aplikasi.
 */
export const REMINDER_SETTINGS_KEY = 'reminder_settings';
export const REMINDER_SENT_KEY = 'reminder_sent';

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const readReminderSettings = () => normalizeReminderSettings(readJson(REMINDER_SETTINGS_KEY, null));
export const writeReminderSettings = settings => writeJson(REMINDER_SETTINGS_KEY, normalizeReminderSettings(settings));
export const readSentReminders = () => {
  const value = readJson(REMINDER_SENT_KEY, []);
  return Array.isArray(value) ? value : [];
};
export const writeSentReminders = (keys, now = new Date()) => writeJson(REMINDER_SENT_KEY, pruneSentReminders(keys, now));

/** 'granted' | 'denied' | 'default' | 'unsupported' */
export function notificationPermission() {
  return typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported';
}

export async function requestNotificationPermission() {
  if (notificationPermission() === 'unsupported') return 'unsupported';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return notificationPermission();
  }
}

/*
 * Tampilkan satu notifikasi sistem. Input: { title, body, tag, onClick }. Output: true bila terkirim sebagai
 * notifikasi sistem, false bila tidak (pemanggil lalu menampilkan pemberitahuan di dalam aplikasi).
 */
export function showSystemNotification({ title, body, tag, onClick }) {
  if (notificationPermission() !== 'granted') return false;
  try {
    const notification = new window.Notification(title, { body, tag, icon: './icon.png' });
    notification.onclick = () => {
      window.electronAPI?.showWindow?.();
      window.focus();
      onClick?.();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
