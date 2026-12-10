import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCalendar, courseSessions, escapeIcsText } from '../src/utils/icsExport.js';

// Kamis, 10 Desember 2026 (tanggal sintetis).
const NOW = new Date(2026, 11, 10, 9, 0);
const TASKS = [
  { id: 1, title: 'Makalah, bab 1; revisi', deadline: '2026-12-12', course: 'Kewirausahaan', status: 'todo' },
  { id: 2, title: 'Selesai', deadline: '2026-12-12', status: 'done', done: true },
  { id: 3, title: 'UAS', deadline: '2026-12-20', type: 'event' },
];
const COURSES = [
  { id: 'a', name: 'Pemrograman Mobile', schedules: [{ day: 'Senin', timeStart: '18:30', timeEnd: '21:00', room: 'Lab 1', lecturer: 'Dosen A' }] },
  { id: 'b', name: 'Tanpa jam', day: 'Selasa' },
];
const SETTINGS = { enabled: true, offsets: ['H-1', 'Hari H'], time: '07:00' };

test('escapeIcsText meloloskan karakter khusus RFC 5545', () => {
  assert.equal(escapeIcsText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('kalender valid: pembuka, penutup, CRLF, dan jumlah acara', () => {
  const { text, taskCount, classCount } = buildCalendar({ tasks: TASKS, courses: COURSES, settings: SETTINGS, now: NOW });
  assert.equal(taskCount, 2, 'tugas selesai dilewati');
  assert.equal(classCount, 1, 'kuliah tanpa jam dilewati');
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  assert.equal(text.split('BEGIN:VEVENT').length - 1, 3);
  assert.doesNotMatch(text, /[^\r]\n/, 'semua baris memakai CRLF');
});

test('tugas: seharian, judul diloloskan, alarm H-1 dan Hari H jam 07.00', () => {
  const { text } = buildCalendar({ tasks: [TASKS[0]], settings: SETTINGS, now: NOW });
  assert.match(text, /DTSTART;VALUE=DATE:20261212\r\nDTEND;VALUE=DATE:20261213/);
  assert.match(text, /SUMMARY:Tenggat: Makalah\\, bab 1\\; revisi/);
  assert.match(text, /TRIGGER:-PT17H\r\n/);
  assert.match(text, /TRIGGER:PT7H\r\n/);
  assert.match(text, /DESCRIPTION:Mata kuliah: Kewirausahaan/);
});

test('agenda memakai label Agenda; pengingat dimatikan berarti tanpa alarm tugas', () => {
  const { text } = buildCalendar({ tasks: [TASKS[2]], settings: { ...SETTINGS, enabled: false }, now: NOW });
  assert.match(text, /SUMMARY:Agenda: UAS/);
  assert.doesNotMatch(text, /BEGIN:VALARM/);
});

test('kuliah mingguan: Senin berikutnya, jam floating, 16 minggu, alarm 30 menit', () => {
  const { text } = buildCalendar({ courses: COURSES, settings: SETTINGS, now: NOW });
  assert.match(text, /DTSTART:20261214T183000\r\nDTEND:20261214T210000\r\nRRULE:FREQ=WEEKLY;COUNT=16/);
  assert.match(text, /LOCATION:Lab 1/);
  assert.match(text, /TRIGGER:-PT30M/);
});

test('courseSessions: schedules dipakai, lalu jatuh ke hari mata kuliah; data aneh aman', () => {
  assert.equal(courseSessions(COURSES[0])[0].room, 'Lab 1');
  assert.equal(courseSessions(COURSES[1])[0].day, 'Selasa');
  assert.deepEqual(courseSessions(null), []);
});

test('baris panjang dilipat dengan spasi di awal lanjutan', () => {
  const { text } = buildCalendar({ tasks: [{ id: 9, title: 'x'.repeat(200), deadline: '2026-12-12' }], settings: SETTINGS, now: NOW });
  for (const line of text.split('\r\n')) assert.ok(line.length <= 70, `baris terlalu panjang: ${line.length}`);
  assert.match(text, /\r\n x/);
});
