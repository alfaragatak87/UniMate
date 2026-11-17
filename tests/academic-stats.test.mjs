import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeAcademicStats,
  daysUntilDate,
  summarizeTasks,
  buildScheduleRail,
  formatCountdown,
  getTrendData,
  getTrendDomain,
  listActiveCourses,
} from '../src/utils/academicStats.js';

// Semua data di berkas ini sintetis.
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

const course = (name, sks, gradePoint, extra = {}) => ({
  id: `c-${name}`,
  name,
  sks,
  grade: gradePoint === null || gradePoint === undefined ? null : 'X',
  gradePoint,
  ...extra,
});

const sem = (name, courses, extra = {}) => ({ id: name, name, gpa: 0, status: 'past', courses, ...extra });

// ---------------------------------------------------------------- computeAcademicStats

test('computeAcademicStats: data kosong atau bukan array menghasilkan mode none', () => {
  for (const input of [undefined, null, [], 'x', 42, {}]) {
    const stats = computeAcademicStats(input);
    assert.equal(stats.ipk, null);
    assert.equal(stats.ipkMode, 'none');
    assert.equal(stats.sksLulus, null);
    assert.equal(stats.incomplete, false);
  }
});

test('computeAcademicStats: IPK berbobot SKS dan SKS lulus pada data normal', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Kalkulus', 3, 4.0), course('Fisika', 2, 3.0), course('Algoritma', 3, 2.0)]),
  ]);
  assert.equal(stats.ipk, 3.0); // (12 + 6 + 6) / 8
  assert.equal(stats.sksLulus, 8);
  assert.equal(stats.ipkMode, 'exact');
  assert.equal(stats.incomplete, false);
});

test('computeAcademicStats: bobot SKS berbeda dari rata-rata biasa', () => {
  const stats = computeAcademicStats([sem('Semester 1', [course('A', 4, 4.0), course('B', 1, 1.0)])]);
  assert.equal(stats.ipk, 3.4); // bukan (4.0 + 1.0) / 2 = 2.5
});

test('computeAcademicStats: nilai 0 ikut IPK tetapi tidak dihitung SKS lulus', () => {
  const stats = computeAcademicStats([sem('Semester 1', [course('Lulus', 3, 4.0), course('Gagal', 3, 0)])]);
  assert.equal(stats.ipk, 2.0);
  assert.equal(stats.sksLulus, 3);
  assert.equal(stats.incomplete, false);
});

test('computeAcademicStats: SKS null pada course bernilai ditandai tidak lengkap', () => {
  const stats = computeAcademicStats([sem('Semester 1', [course('Valid', 3, 4.0), course('TanpaSks', null, 3.0)])]);
  assert.equal(stats.ipk, 4.0);
  assert.equal(stats.sksLulus, 3);
  assert.equal(stats.incomplete, true);
  assert.equal(stats.incompleteCount, 1);
  assert.equal(stats.ipkMode, 'estimate');
});

test('computeAcademicStats: gradePoint null diturunkan dari huruf nilai standar', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Valid', 2, 3.0), { id: 'x', name: 'HurufSaja', sks: 3, grade: 'A', gradePoint: null }]),
  ]);
  assert.equal(stats.ipk, 3.6); // (2 x 3.0 + 3 x 4.0) / 5
  assert.equal(stats.sksLulus, 5);
  assert.equal(stats.incomplete, false);
  assert.equal(stats.ipkMode, 'exact');
});

test('computeAcademicStats: turunan huruf memakai skala standar, huruf kecil dan spasi dinormalisasi', () => {
  const letters = { 'A-': 3.75, 'B+': 3.25, 'b+': 3.25, ' c ': 2.0, 'D+': 1.25, 'AB': 3.5 };
  for (const [letter, expected] of Object.entries(letters)) {
    const stats = computeAcademicStats([sem('Semester 1', [{ id: letter, name: `M${letter}`, sks: 2, grade: letter }])]);
    assert.equal(stats.ipk, expected, `huruf ${letter}`);
    assert.equal(stats.incomplete, false);
  }
});

test('computeAcademicStats: huruf E menurunkan bobot 0 (masuk IPK, bukan SKS lulus)', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [{ id: 'e', name: 'Gagal', sks: 3, grade: 'E' }, { id: 'a', name: 'Lulus', sks: 3, grade: 'A' }]),
  ]);
  assert.equal(stats.ipk, 2.0);
  assert.equal(stats.sksLulus, 3);
});

test('computeAcademicStats: huruf tidak dikenal tidak diturunkan dan ditandai tidak lengkap', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Valid', 3, 4.0), { id: 'z', name: 'Aneh', sks: 3, grade: 'Z' }, { id: 't', name: 'Teks', sks: 3, grade: 'Lulus' }]),
  ]);
  assert.equal(stats.ipk, 4.0);
  assert.equal(stats.incompleteCount, 2);
  assert.equal(stats.ipkMode, 'estimate');
});

test('computeAcademicStats: gradePoint eksplisit menang atas huruf, dan nilai eksplisit rusak tidak ditimpa huruf', () => {
  const explicit = computeAcademicStats([sem('Semester 1', [{ id: 'm', name: 'Beda', sks: 3, grade: 'A', gradePoint: 3.0 }])]);
  assert.equal(explicit.ipk, 3.0);
  const broken = computeAcademicStats([sem('Semester 1', [{ id: 'r', name: 'Rusak', sks: 3, grade: 'A', gradePoint: 9 }])]);
  assert.equal(broken.ipk, null);
  assert.equal(broken.incompleteCount, 1);
});

test('computeAcademicStats: course belum bernilai (semester berjalan) bukan tidak lengkap', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Lama', 3, 3.0)]),
    sem('Semester 2', [{ id: 'b', name: 'Berjalan', sks: 3, grade: null, gradePoint: null }], { status: 'current' }),
  ]);
  assert.equal(stats.ipk, 3.0);
  assert.equal(stats.incomplete, false);
  assert.equal(stats.ipkMode, 'exact');
});

test('computeAcademicStats: alias point dipakai bila gradePoint kosong', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [{ id: 'p', name: 'Alias', sks: 2, grade: 'A', point: 4.0 }]),
  ]);
  assert.equal(stats.ipk, 4.0);
  assert.equal(stats.sksLulus, 2);
});

test('computeAcademicStats: fallback ke rata-rata IPS bila tidak ada course bernilai, ditandai perkiraan', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [], { gpa: 3.5 }),
    sem('Semester 2', [], { gpa: '3.0' }),
    sem('Semester 3', [], { gpa: 0 }),
    sem('Semester 4', [], { gpa: 'abc' }),
  ]);
  assert.equal(stats.ipk, 3.25);
  assert.equal(stats.ipkMode, 'estimate');
  assert.equal(stats.sksLulus, null);
});

test('computeAcademicStats: campuran valid, tidak lengkap, dan belum bernilai', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('A', 3, 4.0), course('B', 3, 2.0), course('Rusak', null, 4.0)]),
    sem('Semester 2', [{ id: 'z', name: 'Belum', sks: 3, grade: null, gradePoint: null }], { status: 'current' }),
  ]);
  assert.equal(stats.ipk, 3.0);
  assert.equal(stats.sksLulus, 6);
  assert.equal(stats.incompleteCount, 1);
  assert.equal(stats.ipkMode, 'estimate');
});

test('computeAcademicStats: data rusak tidak melempar error dan diabaikan', () => {
  const stats = computeAcademicStats([
    null,
    undefined,
    'bukan semester',
    { id: 1, name: 'Semester 1', courses: 'bukan array' },
    { id: 2, name: 'Semester 2', courses: [null, undefined, 'MatkulString', 7] },
    sem('Semester 3', [
      course('SksTeks', 'abc', 3.0),
      course('SksBesar', 99, 3.0),
      course('SksNol', 0, 3.0),
      course('GpLebih', 3, 5),
      course('GpNegatif', 3, -1),
      course('GpNaN', 3, Number.NaN),
      course('Baik', 3, '3.5'),
    ]),
  ]);
  assert.equal(stats.ipk, 3.5);
  assert.equal(stats.sksLulus, 3);
  assert.equal(stats.incomplete, true);
  assert.equal(stats.incompleteCount, 6);
});

test('computeAcademicStats: tidak memutasi input', () => {
  const input = deepFreeze([sem('Semester 1', [course('A', 3, 4.0)], { gpa: 4 })]);
  assert.doesNotThrow(() => computeAcademicStats(input));
});

// ---- mata kuliah ulang

test('course ulang: kode sama di dua semester dihitung sekali dengan nilai terbaru', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Kalkulus I', 3, 0, { code: 'MAT101' })]),
    sem('Semester 3', [course('Kalkulus I', 3, 3.0, { code: 'mat 101' })]),
    sem('Semester 2', [course('Fisika', 3, 4.0, { code: 'FIS101' })]),
  ]);
  assert.equal(stats.ipk, 3.5); // (3 x 3.0 + 3 x 4.0) / 6
  assert.equal(stats.sksLulus, 6);
  assert.equal(stats.repeatedCount, 1);
});

test('course ulang: tanpa kode, nama ternormalisasi (spasi, huruf besar, label legacy) dihitung sekali', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Kalkulus  I (Nilai: E)', 3, 0)]),
    sem('Semester 2', [course('kalkulus i', 3, 4.0)]),
  ]);
  assert.equal(stats.ipk, 4.0);
  assert.equal(stats.sksLulus, 3);
  assert.equal(stats.repeatedCount, 1);
});

test('course ulang: urutan terbaru ditentukan nomor semester pada nama, bukan urutan array', () => {
  const stats = computeAcademicStats([
    sem('Semester 3 (Ganjil 2025/2026)', [course('Statistika', 3, 4.0, { code: 'STA1' })]),
    sem('Semester 1 (Ganjil 2024/2025)', [course('Statistika', 3, 1.0, { code: 'STA1' })]),
  ]);
  assert.equal(stats.ipk, 4.0);
});

test('course ulang: nomor semester sama atau tidak ada memakai urutan array (yang belakangan menang)', () => {
  const stats = computeAcademicStats([
    sem('Transfer A', [course('Etika', 2, 2.0, { code: 'ETK' })]),
    sem('Transfer B', [course('Etika', 2, 3.0, { code: 'ETK' })]),
  ]);
  assert.equal(stats.ipk, 3.0);
});

test('course ulang: instance terbaru belum bernilai, pakai nilai terbaru yang sudah ada', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Basis Data', 3, 1.0, { code: 'BD1' })]),
    sem('Semester 3', [{ id: 'r', name: 'Basis Data', code: 'BD1', sks: 3, grade: null, gradePoint: null }], {
      status: 'current',
    }),
  ]);
  assert.equal(stats.ipk, 1.0);
  assert.equal(stats.sksLulus, 3);
  assert.equal(stats.incomplete, false);
});

test('course ulang: instance bernilai terbaru tidak valid tidak jatuh ke nilai lama, ditandai tidak lengkap', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Jaringan', 3, 4.0, { code: 'JAR1' })]),
    sem('Semester 3', [{ id: 'j', name: 'Jaringan', code: 'JAR1', sks: 3, grade: 'Z', gradePoint: null }]),
  ]);
  assert.equal(stats.ipk, null);
  assert.equal(stats.incomplete, true);
  assert.equal(stats.sksLulus, null);
  assert.equal(stats.ipkMode, 'none');
});

test('course ulang: satu instance ber-kode dan satu tanpa kode dengan nama sama digabung', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Pemrograman Web', 3, 2.0)]),
    sem('Semester 4', [course('Pemrograman Web', 3, 4.0, { code: 'WEB1' })]),
  ]);
  assert.equal(stats.ipk, 4.0);
  assert.equal(stats.sksLulus, 3);
});

test('course ulang: nama sama tetapi kode berbeda tidak digabung', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Seminar', 2, 4.0, { code: 'SEM-A' })]),
    sem('Semester 2', [course('Seminar', 2, 2.0, { code: 'SEM-B' })]),
  ]);
  assert.equal(stats.ipk, 3.0);
  assert.equal(stats.sksLulus, 4);
  assert.equal(stats.repeatedCount, 0);
});

test('course ulang: nama ambigu (dua kode berbeda) tidak menyerap instance tanpa kode', () => {
  const stats = computeAcademicStats([
    sem('Semester 1', [course('Seminar', 2, 4.0, { code: 'SEM-A' })]),
    sem('Semester 2', [course('Seminar', 2, 2.0, { code: 'SEM-B' })]),
    sem('Semester 3', [course('Seminar', 2, 3.0)]),
  ]);
  assert.equal(stats.sksLulus, 6); // tiga course berbeda
});

// ---------------------------------------------------------------- summarizeTasks

const NOW = new Date(2026, 10, 16, 9, 41); // Senin 16 Nov 2026, waktu lokal

const task = (id, deadline, extra = {}) => ({ id, title: `Tugas ${id}`, deadline, type: 'task', done: false, ...extra });

test('summarizeTasks: hanya tugas aktif bertipe task yang belum selesai', () => {
  const result = summarizeTasks(
    [
      task(1, '2026-11-20'),
      task(2, '2026-11-20', { done: true }),
      task(3, '2026-11-20', { type: 'event' }),
      task(4, '2026-11-20', { type: 'file' }),
    ],
    NOW,
  );
  assert.equal(result.activeCount, 1);
  assert.equal(result.upcoming.length, 1);
});

test('summarizeTasks: terlambat, hari ini, dan mendatang memakai tanggal lokal', () => {
  const result = summarizeTasks(
    [task('a', '2026-11-15'), task('b', '2026-11-16'), task('c', '2026-11-17'), task('d', '2026-11-16T23:30:00')],
    new Date(2026, 10, 16, 23, 59),
  );
  const byId = Object.fromEntries(result.upcoming.map(t => [t.id, t.dueState]));
  assert.equal(byId.a, 'overdue');
  assert.equal(byId.b, 'today');
  assert.equal(byId.c, 'upcoming');
  assert.equal(byId.d, 'today');
  assert.equal(result.overdueCount, 1);
  assert.equal(result.todayCount, 2);
});

test('summarizeTasks: urut deadline naik, tanpa deadline terakhir, maksimum lima, hitungan memakai semua tugas', () => {
  const tasks = [
    task('nodl', ''),
    task('e', '2026-11-30'),
    task('late1', '2026-11-01'),
    task('late2', '2026-11-02'),
    task('f', '2026-12-01'),
    task('g', '2026-12-02'),
    task('h', '2026-12-03'),
  ];
  const result = summarizeTasks(tasks, NOW);
  assert.deepEqual(result.upcoming.map(t => t.id), ['late1', 'late2', 'e', 'f', 'g']);
  assert.equal(result.activeCount, 7);
  assert.equal(result.overdueCount, 2);
});

test('summarizeTasks: deadline tidak valid dianggap tanpa deadline; input rusak aman', () => {
  const result = summarizeTasks([task('x', 'bukan tanggal'), null, undefined, 'str', task('y', '2026-11-20')], NOW);
  assert.equal(result.activeCount, 2);
  assert.equal(result.upcoming[0].id, 'y');
  assert.equal(result.upcoming[1].dueState, 'none');
  for (const bad of [undefined, null, 'x', {}]) {
    const r = summarizeTasks(bad, NOW);
    assert.equal(r.activeCount, 0);
    assert.deepEqual(r.upcoming, []);
  }
});

// ---------------------------------------------------------------- buildScheduleRail

const klass = (name, day, timeStart, timeEnd, extra = {}) => ({ id: name, name, day, timeStart, timeEnd, ...extra });

test('buildScheduleRail: hanya kelas hari ini, urut jam mulai, penanda Sekarang di posisi kronologis', () => {
  const rail = buildScheduleRail(
    [
      klass('Siang', 'Senin', '13:00', '14:40'),
      klass('Pagi', 'Senin', '07:30', '09:10'),
      klass('Berjalan', 'Senin', '09:00', '10:40'),
      klass('Selasa', 'Selasa', '08:00', '09:00'),
    ],
    NOW, // 09:41
  );
  assert.deepEqual(rail.items.map(i => i.course.name), ['Pagi', 'Berjalan', 'Siang']);
  assert.deepEqual(rail.items.map(i => i.status), ['selesai', 'berlangsung', 'berikutnya']);
  assert.equal(rail.markerIndex, 2); // setelah dua kelas yang sudah mulai
  assert.equal(rail.next.course.name, 'Siang');
  assert.equal(rail.minutesUntilNext, 199); // 13:00 - 09:41
});

test('buildScheduleRail: semua kelas selesai tidak punya kelas berikutnya', () => {
  const rail = buildScheduleRail([klass('Pagi', 'Senin', '07:30', '09:10')], NOW);
  assert.equal(rail.next, null);
  assert.equal(rail.minutesUntilNext, null);
  assert.equal(rail.markerIndex, 1);
});

test('buildScheduleRail: kelas belum mulai menaruh penanda di awal', () => {
  const rail = buildScheduleRail([klass('Sore', 'Senin', '15.00', '16.40')], NOW);
  assert.equal(rail.markerIndex, 0);
  assert.equal(rail.items[0].status, 'berikutnya');
});

test('buildScheduleRail: jam tidak valid ditaruh di akhir tanpa status waktu', () => {
  const rail = buildScheduleRail(
    [klass('TanpaJam', 'Senin', '', ''), klass('Pagi', 'Senin', '07:30', '09:10'), klass('Rusak', 'Senin', '25:99', 'x')],
    NOW,
  );
  assert.deepEqual(rail.items.map(i => i.course.name), ['Pagi', 'TanpaJam', 'Rusak']);
  assert.equal(rail.items[1].status, 'tanpa-jam');
  assert.equal(rail.markerIndex, 1);
});

test('buildScheduleRail: nama hari dinormalisasi dan input rusak aman', () => {
  const jumat = new Date(2026, 10, 20, 8, 0);
  const rail = buildScheduleRail([klass('Jumat', "Jum'at", '10:00', '11:00'), null, 'MatkulString', { name: 'TanpaHari' }], jumat);
  assert.equal(rail.items.length, 1);
  for (const bad of [undefined, null, 'x', {}]) {
    assert.deepEqual(buildScheduleRail(bad, NOW).items, []);
  }
});

test('formatCountdown: format jam dan menit singkat', () => {
  assert.equal(formatCountdown(199), 'dalam 3 j 19 m');
  assert.equal(formatCountdown(60), 'dalam 1 j');
  assert.equal(formatCountdown(25), 'dalam 25 m');
  assert.equal(formatCountdown(0), 'sebentar lagi');
  assert.equal(formatCountdown(null), '');
  assert.equal(formatCountdown(Number.NaN), '');
});

// ---------------------------------------------------------------- getTrendData

test('getTrendData: grafik hanya bila minimal empat semester ber-IPS, urut nomor semester', () => {
  const four = getTrendData([
    sem('Semester 4', [], { gpa: 3.4 }),
    sem('Semester 1', [], { gpa: 3.0 }),
    sem('Semester 3', [], { gpa: '3.2' }),
    sem('Semester 2', [], { gpa: 3.1 }),
    sem('Semester 5', [], { gpa: 0 }),
  ]);
  assert.equal(four.useChart, true);
  assert.deepEqual(four.points.map(p => p.ips), [3.0, 3.1, 3.2, 3.4]);
  assert.deepEqual(four.points.map(p => p.label), ['Smt 1', 'Smt 2', 'Smt 3', 'Smt 4']);

  const three = getTrendData([sem('Semester 1', [], { gpa: 3 }), sem('Semester 2', [], { gpa: 3 }), sem('Semester 3', [], { gpa: 3 })]);
  assert.equal(three.useChart, false);
  assert.equal(three.points.length, 3);
  assert.deepEqual(getTrendData(undefined), { points: [], useChart: false });
});

// ---------------------------------------------------------------- listActiveCourses

test('listActiveCourses: hanya semester current, key stabil dan unik, SKS tidak valid menjadi null', () => {
  const courses = listActiveCourses([
    sem('Semester 1', [course('Lama', 3, 4.0)], { status: 'past' }),
    sem('Semester 2', [course('Aktif', 3, null), 'Legacy', 'Legacy', { name: 'TanpaId', sks: 'x' }, null], {
      status: 'current',
    }),
  ]);
  assert.deepEqual(courses.map(c => c.name), ['Aktif', 'Legacy', 'Legacy', 'TanpaId']);
  assert.equal(new Set(courses.map(c => c.key)).size, courses.length);
  assert.equal(courses[0].sks, 3);
  assert.equal(courses[3].sks, null);
  assert.deepEqual(listActiveCourses(undefined), []);
});

// ---------------------------------------------------------------- daysUntilDate

test('daysUntilDate: selisih hari kalender lokal, bukan jam', () => {
  const lateEvening = new Date(2026, 10, 16, 23, 59);
  const earlyMorning = new Date(2026, 10, 16, 0, 5);
  assert.equal(daysUntilDate('2026-12-09', lateEvening), 23);
  assert.equal(daysUntilDate('2026-12-09', earlyMorning), 23);
  assert.equal(daysUntilDate('2026-11-17', lateEvening), 1);
  assert.equal(daysUntilDate('2026-11-16', lateEvening), 0);
  assert.equal(daysUntilDate('2027-01-01', earlyMorning), 46);
});

test('daysUntilDate: tanggal lalu, kosong, atau tidak valid menghasilkan null', () => {
  const now = new Date(2026, 10, 16, 10, 0);
  for (const value of ['2026-11-15', '', null, undefined, 'bukan tanggal', '2026-02-31', 12345]) {
    assert.equal(daysUntilDate(value, now), null, String(value));
  }
});

test('daysUntilDate: string ISO dengan jam memakai tanggalnya saja', () => {
  const now = new Date(2026, 10, 16, 23, 30);
  assert.equal(daysUntilDate('2026-11-20T08:00:00', now), 4);
});

// ---------------------------------------------------------------- getTrendDomain

test('getTrendDomain: batas bawah = max(0, floor(min x 2) / 2 - 0.5), batas atas 4', () => {
  const points = values => values.map(ips => ({ ips }));
  assert.deepEqual(getTrendDomain(points([3.2, 3.4, 3.1, 3.55])), { domain: [2.5, 4], ticks: [2.5, 3, 3.5, 4] });
  assert.deepEqual(getTrendDomain(points([3.55, 3.8])), { domain: [3, 4], ticks: [3, 3.5, 4] });
  assert.deepEqual(getTrendDomain(points([4])), { domain: [3.5, 4], ticks: [3.5, 4] });
  assert.deepEqual(getTrendDomain(points([2.0, 3.0])), { domain: [1.5, 4], ticks: [2, 3, 4] });
  assert.deepEqual(getTrendDomain(points([0.2, 3.0])), { domain: [0, 4], ticks: [0, 1, 2, 3, 4] });
});

test('getTrendDomain: tanpa data atau data rusak kembali ke 0-4', () => {
  const fallback = { domain: [0, 4], ticks: [0, 1, 2, 3, 4] };
  assert.deepEqual(getTrendDomain([]), fallback);
  assert.deepEqual(getTrendDomain(undefined), fallback);
  assert.deepEqual(getTrendDomain([{ ips: 'x' }, null]), fallback);
});
