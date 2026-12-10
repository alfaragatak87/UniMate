import { normalizeReminderSettings, REMINDER_OFFSETS } from './deadlineReminders.js';
import { parseLocalDate, resolveTaskColumn } from './taskBoard.js';

/*
 * Ekspor kalender iCalendar (.ics, RFC 5545) dari tugas aktif dan jadwal kuliah mingguan, supaya pengingat tetap
 * datang dari Google Calendar atau kalender HP meski UniMate tertutup. Fungsi murni (tests/ics-export.test.mjs).
 * Waktu ditulis "floating" (tanpa zona) agar jam kuliah tetap sama di zona mana pun perangkat penerima berada.
 */

const DAY_INDEX = Object.freeze({ minggu: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 });
// Kelas diulang selama satu semester, lalu berhenti (jadwal semester berikutnya biasanya berubah).
const SEMESTER_WEEKS = 16;
const CLASS_ALARM_MINUTES = 30;
const FOLD_LIMIT = 70;
const CLOCK_PATTERN = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;

const pad = value => String(value).padStart(2, '0');
const dateStamp = date => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
const utcStamp = date => `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;

/** Escape teks sesuai RFC 5545: backslash, titik koma, koma, dan baris baru. */
export function escapeIcsText(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// Baris panjang dilipat: lanjutan diawali satu spasi.
function fold(line) {
  if (line.length <= FOLD_LIMIT) return line;
  const parts = [line.slice(0, FOLD_LIMIT)];
  for (let i = FOLD_LIMIT; i < line.length; i += FOLD_LIMIT - 1) parts.push(` ${line.slice(i, i + FOLD_LIMIT - 1)}`);
  return parts.join('\r\n');
}

// Pemicu alarm relatif terhadap awal hari tenggat (00.00): mis. H-1 jam 07.00 = -PT17H.
function alarmTrigger(minutesFromStart) {
  const sign = minutesFromStart < 0 ? '-' : '';
  const total = Math.abs(minutesFromStart);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${sign}PT${hours}H${minutes ? `${minutes}M` : ''}`;
}

function alarm(trigger, description) {
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeIcsText(description)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
}

function taskEvent(task, config, stamp) {
  const deadline = parseLocalDate(task.deadline);
  const next = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate() + 1);
  const label = task.type === 'event' ? 'Agenda' : 'Tenggat';
  const summary = `${label}: ${task.title || 'Tugas tanpa judul'}`;
  const [hours, minutes] = config.time.split(':').map(Number);
  const alarms = config.offsets.flatMap(offset => alarm(alarmTrigger(-REMINDER_OFFSETS[offset] * 1440 + hours * 60 + minutes), summary));
  return [
    'BEGIN:VEVENT', `UID:tugas-${task.id}-${dateStamp(deadline)}@unimate`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dateStamp(deadline)}`, `DTEND;VALUE=DATE:${dateStamp(next)}`, `SUMMARY:${escapeIcsText(summary)}`,
    ...(task.course ? [`DESCRIPTION:${escapeIcsText(`Mata kuliah: ${task.course}`)}`] : []),
    ...alarms, 'END:VEVENT',
  ];
}

function parseClock(value) {
  const match = typeof value === 'string' ? value.trim().match(CLOCK_PATTERN) : null;
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/** Sesi kuliah dari satu mata kuliah: memakai `schedules` bila ada, kalau tidak hari/jam pada mata kuliah itu. */
export function courseSessions(course) {
  if (!course || typeof course !== 'object') return [];
  const list = Array.isArray(course.schedules) && course.schedules.some(s => s && s.day) ? course.schedules : [course];
  return list.filter(s => s && typeof s.day === 'string' && s.day.trim()).map(s => ({
    name: String(course.name || 'Kuliah'),
    day: s.day.trim(),
    timeStart: s.timeStart || course.timeStart || '',
    timeEnd: s.timeEnd || course.timeEnd || '',
    room: s.room || course.room || '',
    lecturer: s.lecturer || course.lecturer || '',
  }));
}

function classEvent(session, index, now, stamp) {
  const dayIndex = DAY_INDEX[session.day.toLowerCase()];
  const start = parseClock(session.timeStart);
  const end = parseClock(session.timeEnd);
  if (dayIndex === undefined || !start || !end) return [];
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((dayIndex - now.getDay() + 7) % 7));
  const at = ([h, m]) => `${dateStamp(first)}T${pad(h)}${pad(m)}00`;
  const detail = [session.lecturer && `Dosen: ${session.lecturer}`].filter(Boolean).join('\n');
  return [
    'BEGIN:VEVENT', `UID:kuliah-${index}-${dateStamp(first)}@unimate`, `DTSTAMP:${stamp}`,
    `DTSTART:${at(start)}`, `DTEND:${at(end)}`, `RRULE:FREQ=WEEKLY;COUNT=${SEMESTER_WEEKS}`,
    `SUMMARY:${escapeIcsText(session.name)}`,
    ...(session.room ? [`LOCATION:${escapeIcsText(session.room)}`] : []),
    ...(detail ? [`DESCRIPTION:${escapeIcsText(detail)}`] : []),
    ...alarm(`-PT${CLASS_ALARM_MINUTES}M`, `${session.name} mulai 30 menit lagi`), 'END:VEVENT',
  ];
}

/*
 * Input: tasks (college_tasks), courses (mata kuliah semester aktif), settings (pengingat), now.
 * Output: { text: isi .ics (CRLF), taskCount, classCount }. Tugas selesai, berkas, dan tanpa tenggat dilewati.
 */
export function buildCalendar({ tasks = [], courses = [], settings, now = new Date() }) {
  const config = normalizeReminderSettings(settings);
  if (!config.enabled) config.offsets = [];
  const stamp = utcStamp(now);
  const activeTasks = (Array.isArray(tasks) ? tasks : []).filter(t => t && typeof t === 'object' && t.type !== 'file'
    && resolveTaskColumn(t) !== 'done' && parseLocalDate(t.deadline));
  const classEvents = (Array.isArray(courses) ? courses : []).flatMap(courseSessions)
    .map((session, i) => classEvent(session, i, now, stamp)).filter(lines => lines.length > 0);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UniMate//Jadwal dan Tenggat//ID', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:UniMate',
    ...activeTasks.flatMap(t => taskEvent(t, config, stamp)), ...classEvents.flat(), 'END:VCALENDAR',
  ];
  return { text: `${lines.map(fold).join('\r\n')}\r\n`, taskCount: activeTasks.length, classCount: classEvents.length };
}
