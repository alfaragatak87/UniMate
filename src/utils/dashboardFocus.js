import { formatCountdown } from './academicStats.js';

/*
 * Isi kartu fokus Dashboard: satu jawaban untuk "sekarang aku harus ke mana?". Hanya memakai data hari ini yang sudah
 * dihitung (rel jadwal dari buildScheduleRail); tidak mengarang angka. Fungsi murni, diuji tanpa DOM.
 *
 * kind: 'berlangsung' | 'berikutnya' | 'selesai' | 'tanpa-jam' | 'kosong' | 'libur' | 'tanpa-matkul' | 'tanpa-semester'
 */

const pad2 = value => String(value).padStart(2, '0');

export const formatClock = minutes => `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;

function timeAndRoom(item) {
  const range = `${formatClock(item.startMin)}–${formatClock(item.endMin)}`;
  return item.course.room ? `${range} · ${item.course.room}` : range;
}

function deadlineHint(nextTask) {
  return nextTask ? `Tenggat terdekat: ${nextTask.title}, ${nextTask.whenLabel}.` : '';
}

const dayKeyOf = date => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();

function parseDeadlineDayKey(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return valid ? dayKeyOf(date) : null;
}

/*
 * Tenggat terdekat yang belum lewat, dari SEMUA tugas aktif (bukan hanya lima item pertama summarizeTasks, yang
 * mendahulukan tugas terlambat). Tugas tanpa tenggat valid diabaikan. Mengembalikan null bila tidak ada.
 */
export function pickNearestDeadline(tasks, now = new Date()) {
  const todayKey = dayKeyOf(now);
  const candidates = (Array.isArray(tasks) ? tasks : [])
    .filter(task => task && typeof task === 'object' && task.type === 'task' && !task.done)
    .map(task => ({ task, key: parseDeadlineDayKey(task.deadline) }))
    .filter(entry => entry.key !== null && entry.key >= todayKey)
    .sort((a, b) => a.key - b.key);
  if (candidates.length === 0) return null;
  const { task, key } = candidates[0];
  return { title: String(task.title ?? ''), deadline: task.deadline, isToday: key === todayKey };
}

/**
 * @param {{ rail: ReturnType<typeof import('./academicStats.js').buildScheduleRail>, isHoliday: boolean,
 *   hasCurrentSemester: boolean, courseCount: number,
 *   nextTask: ({ title: string, whenLabel: string } | null), holidayText?: string }} input
 */
export function getFocusState({ rail, isHoliday, hasCurrentSemester, courseCount, nextTask = null, holidayText = '', holidayAction = null }) {
  const items = Array.isArray(rail?.items) ? rail.items : [];

  const ongoing = items.find(item => item.status === 'berlangsung');
  if (ongoing) {
    return {
      kind: 'berlangsung',
      tone: 'primary',
      label: 'Sedang berlangsung',
      title: ongoing.course.name,
      detail: timeAndRoom(ongoing),
      hint: `Selesai ${formatCountdown(ongoing.endMin - rail.nowMinutes)}`,
      actions: [{ to: '/timetable', label: 'Lihat jadwal' }],
    };
  }

  if (rail?.next) {
    return {
      kind: 'berikutnya',
      tone: 'primary',
      label: 'Kelas berikutnya',
      title: rail.next.course.name,
      detail: timeAndRoom(rail.next),
      hint: `Mulai ${formatCountdown(rail.minutesUntilNext)}`,
      actions: [{ to: '/timetable', label: 'Lihat jadwal' }],
    };
  }

  if (items.length > 0) {
    const hasTimed = items.some(item => item.startMin !== null);
    if (hasTimed) {
      // Kelas tanpa jam valid tidak bisa dinyatakan selesai: sebut agar pengguna tidak mengira harinya kosong.
      const untimedCount = items.filter(item => item.startMin === null).length;
      const untimedNote = untimedCount > 0 ? `${untimedCount} kelas lain belum punya jam.` : '';
      return {
        kind: 'selesai',
        tone: 'neutral',
        label: 'Kelas hari ini',
        title: untimedCount > 0 ? 'Kelas berjam hari ini sudah selesai.' : 'Semua kelas hari ini sudah selesai.',
        detail: '',
        hint: [untimedNote, deadlineHint(nextTask)].filter(Boolean).join(' '),
        actions: nextTask ? [{ to: '/tasks', label: 'Lihat tugas' }] : [{ to: '/timetable', label: 'Lihat jadwal' }],
      };
    }
    return {
      kind: 'tanpa-jam',
      tone: 'neutral',
      label: 'Kelas hari ini',
      title: 'Kelas hari ini belum punya jam.',
      detail: '',
      hint: 'Isi jam kelas supaya UniMate bisa menunjukkan kelas berikutnya.',
      actions: [{ to: '/timetable', label: 'Isi jam kelas' }],
    };
  }

  if (isHoliday) {
    return {
      kind: 'libur',
      tone: 'neutral',
      label: 'Libur semester',
      title: 'Tidak ada kelas.',
      detail: '',
      hint: holidayText,
      // Aksi yang menyelesaikan keadaan (mis. atur tanggal semester) lebih berguna daripada melihat jadwal kosong.
      actions: holidayAction ? [{ ...holidayAction, primary: true }] : [{ to: '/timetable', label: 'Lihat jadwal' }],
    };
  }

  if (!hasCurrentSemester) {
    return {
      kind: 'tanpa-semester',
      tone: 'neutral',
      label: 'Mulai dari sini',
      title: 'Belum ada semester aktif.',
      detail: '',
      hint: 'Atur semester atau pindai KRS agar jadwal dan nilai terisi.',
      actions: [
        { to: '/ai-scanner', label: 'Scan KRS', primary: true },
        { to: '/semesters', label: 'Atur semester' },
      ],
    };
  }

  if (courseCount === 0) {
    return {
      kind: 'tanpa-matkul',
      tone: 'neutral',
      label: 'Semester aktif',
      title: 'Semester ini belum punya mata kuliah.',
      detail: '',
      hint: 'Tambahkan mata kuliah atau pindai KRS.',
      actions: [
        { to: '/semesters', label: 'Tambah mata kuliah', primary: true },
        { to: '/ai-scanner', label: 'Scan KRS' },
      ],
    };
  }

  return {
    kind: 'kosong',
    tone: 'neutral',
    label: 'Kelas hari ini',
    title: 'Tidak ada kelas hari ini.',
    detail: '',
    hint: deadlineHint(nextTask),
    actions: nextTask ? [{ to: '/tasks', label: 'Lihat tugas' }] : [{ to: '/timetable', label: 'Lihat jadwal' }],
  };
}
