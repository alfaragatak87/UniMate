import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAppContext } from '../context/AppContext';
import { useMinuteClock } from './useMinuteClock';
import { dueReminders } from '../utils/deadlineReminders';
import { readReminderSettings, readSentReminders, showSystemNotification, writeSentReminders } from '../services/reminderNotifier';

const IN_APP_TOAST_MS = 8000;

/*
 * Penjadwal pengingat tenggat: dipasang sekali di Layout. Tiap pergantian menit (dan saat tugas berubah) mencari
 * pengingat yang jatuh tempo, mengirim notifikasi sistem atau pemberitahuan di dalam aplikasi, lalu mencatat kuncinya
 * supaya tidak terkirim dua kali. Hanya berjalan selama UniMate terbuka (atau berjalan di latar belakang di Electron).
 */
export function useDeadlineReminders() {
  const { tasks } = useAppContext();
  const now = useMinuteClock();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => { navigateRef.current = navigate; }, [navigate]);

  useEffect(() => {
    const sent = readSentReminders();
    const due = dueReminders({ tasks, now, settings: readReminderSettings(), sent });
    if (due.length === 0) return;
    for (const reminder of due) {
      const openTasks = () => navigateRef.current('/tasks');
      const shown = showSystemNotification({ title: reminder.title, body: reminder.body, tag: reminder.key, onClick: openTasks });
      if (!shown) toast(`${reminder.title}: ${reminder.body}`, { id: reminder.key, duration: IN_APP_TOAST_MS });
    }
    writeSentReminders([...sent, ...due.map(r => r.key)], now);
  }, [tasks, now]);
}
