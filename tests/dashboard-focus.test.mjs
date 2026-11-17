import assert from 'node:assert/strict';
import test from 'node:test';
import { buildScheduleRail } from '../src/utils/academicStats.js';
import { formatClock, getFocusState, pickNearestDeadline } from '../src/utils/dashboardFocus.js';

// Selasa, 17 November 2026 pada jam tertentu (tanggal sintetis).
const at = (hours, minutes) => new Date(2026, 10, 17, hours, minutes, 0, 0);

const COURSES = [
  { id: 'a', name: 'Kecerdasan Buatan', day: 'Selasa', timeStart: '07:30', timeEnd: '09:10', room: 'Lab 2' },
  { id: 'b', name: 'Keamanan Informasi', day: 'Selasa', timeStart: '10:00', timeEnd: '11:40', room: 'R. 305' },
  { id: 'c', name: 'Manajemen Proyek TI', day: 'Selasa', timeStart: '13:00', timeEnd: '14:40' },
];

const base = { isHoliday: false, hasCurrentSemester: true, courseCount: 3, nextTask: null };
const state = (now, overrides = {}) => getFocusState({ ...base, rail: buildScheduleRail(COURSES, now), ...overrides });

test('formatClock: dua digit untuk jam dan menit', () => {
  assert.equal(formatClock(7 * 60 + 5), '07:05');
  assert.equal(formatClock(13 * 60), '13:00');
});

test('kelas berlangsung: nama, jam, ruang, dan sisa waktu sampai selesai', () => {
  const focus = state(at(10, 15));
  assert.equal(focus.kind, 'berlangsung');
  assert.equal(focus.tone, 'primary');
  assert.equal(focus.title, 'Keamanan Informasi');
  assert.equal(focus.detail, '10:00–11:40 · R. 305');
  assert.equal(focus.hint, 'Selesai dalam 1 j 25 m');
});

test('kelas berlangsung satu menit lagi selesai tetap menunjukkan sisa waktu', () => {
  const focus = state(at(11, 39));
  assert.equal(focus.kind, 'berlangsung');
  assert.equal(focus.hint, 'Selesai dalam 1 m');
});

test('kelas berikutnya: hitung mundur ke jam mulai, termasuk kelas tanpa ruang', () => {
  const focus = state(at(11, 55));
  assert.equal(focus.kind, 'berikutnya');
  assert.equal(focus.title, 'Manajemen Proyek TI');
  assert.equal(focus.detail, '13:00–14:40');
  assert.equal(focus.hint, 'Mulai dalam 1 j 5 m');
});

test('semua kelas hari ini selesai: menyebut tenggat terdekat bila ada, dan mengarah ke tugas', () => {
  const withTask = state(at(16, 0), { nextTask: { title: 'Makalah Etika Profesi', whenLabel: '22 Nov' } });
  assert.equal(withTask.kind, 'selesai');
  assert.equal(withTask.title, 'Semua kelas hari ini sudah selesai.');
  assert.equal(withTask.hint, 'Tenggat terdekat: Makalah Etika Profesi, 22 Nov.');
  assert.deepEqual(withTask.actions, [{ to: '/tasks', label: 'Lihat tugas' }]);

  const withoutTask = state(at(16, 0));
  assert.equal(withoutTask.hint, '');
  assert.deepEqual(withoutTask.actions, [{ to: '/timetable', label: 'Lihat jadwal' }]);
});

test('semua kelas hari ini tanpa jam valid: mengajak mengisi jam, bukan mengarang kelas berikutnya', () => {
  const untimed = [{ id: 'x', name: 'Etika Profesi', day: 'Selasa', timeStart: '', timeEnd: '' }];
  const focus = getFocusState({ ...base, rail: buildScheduleRail(untimed, at(9, 0)) });
  assert.equal(focus.kind, 'tanpa-jam');
  assert.equal(focus.title, 'Kelas hari ini belum punya jam.');
  assert.equal(focus.actions[0].label, 'Isi jam kelas');
});

test('tidak ada kelas hari ini: menunjukkan tenggat terdekat bila ada', () => {
  const noClasses = buildScheduleRail([{ id: 'z', name: 'Lain', day: 'Rabu', timeStart: '08:00', timeEnd: '09:00' }], at(9, 0));
  const focus = getFocusState({ ...base, rail: noClasses, nextTask: { title: 'Kuis', whenLabel: 'hari ini' } });
  assert.equal(focus.kind, 'kosong');
  assert.equal(focus.title, 'Tidak ada kelas hari ini.');
  assert.equal(focus.hint, 'Tenggat terdekat: Kuis, hari ini.');
});

test('libur semester: tidak mengarang kelas dan memakai teks libur yang diberikan', () => {
  const rail = buildScheduleRail([], at(9, 0));
  const focus = getFocusState({ ...base, rail, isHoliday: true, hasCurrentSemester: false, holidayText: 'Semester 6 dimulai 12 hari lagi.' });
  assert.equal(focus.kind, 'libur');
  assert.equal(focus.hint, 'Semester 6 dimulai 12 hari lagi.');
});

test('pengguna baru tanpa semester aktif: ajakan awal dengan dua aksi jelas', () => {
  const rail = buildScheduleRail([], at(9, 0));
  const focus = getFocusState({ ...base, rail, hasCurrentSemester: false, courseCount: 0 });
  assert.equal(focus.kind, 'tanpa-semester');
  assert.equal(focus.title, 'Belum ada semester aktif.');
  assert.deepEqual(focus.actions.map(action => action.to), ['/ai-scanner', '/semesters']);
  assert.equal(focus.actions[0].primary, true);
});

test('semester aktif tanpa mata kuliah: mengajak menambah mata kuliah', () => {
  const rail = buildScheduleRail([], at(9, 0));
  const focus = getFocusState({ ...base, rail, courseCount: 0 });
  assert.equal(focus.kind, 'tanpa-matkul');
  assert.equal(focus.actions[0].to, '/semesters');
});

test('data rusak tidak membuat fungsi melempar', () => {
  const focus = getFocusState({ rail: null, isHoliday: false, hasCurrentSemester: true, courseCount: 2 });
  assert.equal(focus.kind, 'kosong');
});

test('libur tanpa tanggal semester: aksi utama kartu fokus adalah aksi yang menyelesaikan keadaan', () => {
  const rail = buildScheduleRail([], at(9, 0));
  const focus = getFocusState({
    ...base, rail, isHoliday: true, hasCurrentSemester: false,
    holidayText: 'Tanggal semester berikutnya belum diatur.',
    holidayAction: { to: '/profile', label: 'Atur tanggal' },
  });
  assert.equal(focus.kind, 'libur');
  assert.deepEqual(focus.actions, [{ to: '/profile', label: 'Atur tanggal', primary: true }]);
});

test('kelas berjam selesai tetapi ada kelas tanpa jam: tidak menyatakan semua selesai', () => {
  const mixed = [
    { id: 'a', name: 'Kecerdasan Buatan', day: 'Selasa', timeStart: '07:30', timeEnd: '09:10' },
    { id: 'b', name: 'Etika Profesi', day: 'Selasa', timeStart: '', timeEnd: '' },
  ];
  const focus = getFocusState({ ...base, rail: buildScheduleRail(mixed, at(16, 0)), nextTask: { title: 'Kuis', whenLabel: 'hari ini' } });
  assert.equal(focus.kind, 'selesai');
  assert.equal(focus.title, 'Kelas berjam hari ini sudah selesai.');
  assert.equal(focus.hint, '1 kelas lain belum punya jam. Tenggat terdekat: Kuis, hari ini.');
});

test('pickNearestDeadline: memilih tenggat belum lewat terdekat dari semua tugas, bukan dari lima item pertama', () => {
  const now = at(9, 0);
  const late = Array.from({ length: 7 }, (_, index) => ({ id: `late-${index}`, type: 'task', title: `Terlambat ${index}`, deadline: `2026-11-0${index + 1}` }));
  const tasks = [
    ...late,
    { id: 'z', type: 'task', title: 'Jauh', deadline: '2026-12-20' },
    { id: 'y', type: 'task', title: 'Besok', deadline: '2026-11-18' },
    { id: 'x', type: 'task', title: 'Sudah selesai', deadline: '2026-11-17', done: true },
    { id: 'w', type: 'event', title: 'Bukan tugas', deadline: '2026-11-17' },
    { id: 'v', type: 'task', title: 'Tanpa tenggat', deadline: '' },
  ];
  assert.deepEqual(pickNearestDeadline(tasks, now), { title: 'Besok', deadline: '2026-11-18', isToday: false });
});

test('pickNearestDeadline: tugas jatuh tempo hari ini ditandai, dan data kosong atau rusak menghasilkan null', () => {
  const now = at(9, 0);
  assert.deepEqual(pickNearestDeadline([{ id: 'a', type: 'task', title: 'Kuis', deadline: '2026-11-17' }], now), { title: 'Kuis', deadline: '2026-11-17', isToday: true });
  assert.equal(pickNearestDeadline([], now), null);
  assert.equal(pickNearestDeadline(null, now), null);
  assert.equal(pickNearestDeadline([{ type: 'task', title: 'Lewat', deadline: '2026-11-01' }, null, 'x'], now), null);
});
