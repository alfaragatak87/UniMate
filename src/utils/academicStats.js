/**
 * academicStats.js
 *
 * Fungsi murni untuk statistik akademik Dashboard (IPK, SKS lulus, tugas, jadwal, tren IPS).
 * Tidak membaca atau menulis penyimpanan, tidak memutasi argumen, dan aman terhadap data rusak.
 *
 * Aturan IPK:
 * - IPK = jumlah(sks x gradePoint) / jumlah(sks) atas course yang SKS dan gradePoint-nya valid.
 * - Course ulang (kode sama, atau nama ternormalisasi bila kode tidak ada) dihitung sekali
 *   dengan nilai TERBARU yang sudah ada. Identitas course memakai normalisasi yang sama dengan
 *   mesin impor akademik (academicImportPlan.js).
 * - "Terbaru" ditentukan nomor semester pada nama semester (angka pertama, seperti Semesters.jsx),
 *   lalu urutan array. Semester tanpa nomor dianggap lebih awal dari yang bernomor.
 * - SKS lulus = jumlah SKS course berhasil dihitung dengan gradePoint > 0. Nilai 0 tetap masuk IPK.
 * - Jika tidak ada course yang bisa dihitung, fallback ke rata-rata IPS (tanpa bobot) berlabel perkiraan.
 */

import { isValidSksValue, normalizeCourseCode, normalizeCourseName } from '../services/academicImportPlan.js';
import { STANDARD_GRADE_POINTS } from '../services/offlineAcademicParser.js';

const DAY_NAMES = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
const MIN_TREND_POINTS = 4;
const MAX_UPCOMING_TASKS = 5;
const UNNUMBERED_SEMESTER_RANK = -1;

const isObject = value => value !== null && typeof value === 'object';

function toFiniteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim().replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;

function validSks(course) {
  const raw = course.sks;
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  return isValidSksValue(raw) ? Number(raw) : null;
}

function rawGradePoint(course) {
  return course.gradePoint ?? course.point;
}

/**
 * gradePoint eksplisit yang valid (0-4) selalu menang. Bila gradePoint kosong, diturunkan dari huruf nilai
 * lewat STANDARD_GRADE_POINTS. gradePoint eksplisit yang rusak tidak ditimpa huruf (ditandai tidak lengkap).
 */
function validGradePoint(course) {
  const raw = rawGradePoint(course);
  if (raw !== null && raw !== undefined && raw !== '') {
    const value = toFiniteNumber(raw);
    return value !== null && value >= 0 && value <= 4 ? value : null;
  }
  if (typeof course.grade !== 'string') return null;
  const letter = course.grade.trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(STANDARD_GRADE_POINTS, letter) ? STANDARD_GRADE_POINTS[letter] : null;
}

/** Course dianggap punya nilai bila ada huruf nilai atau gradePoint (sekalipun tidak valid). */
function hasGradeSignal(course) {
  if (typeof course.grade === 'string' && course.grade.trim() !== '') return true;
  const raw = rawGradePoint(course);
  return raw !== null && raw !== undefined && raw !== '';
}

function semesterNumber(semester) {
  const match = String(semester.name ?? '').match(/\d+/);
  return match ? parseInt(match[0], 10) : null;
}

function compareRecency(a, b) {
  return a.semesterRank - b.semesterRank || a.sequence - b.sequence;
}

function collectInstances(semesters) {
  const instances = [];
  if (!Array.isArray(semesters)) return instances;
  let sequence = 0;
  for (const semester of semesters) {
    if (!isObject(semester) || !Array.isArray(semester.courses)) continue;
    const number = semesterNumber(semester);
    const semesterRank = number === null ? UNNUMBERED_SEMESTER_RANK : number;
    for (const course of semester.courses) {
      if (!isObject(course)) continue;
      sequence += 1;
      instances.push({
        course,
        semesterRank,
        sequence,
        code: normalizeCourseCode(typeof course.code === 'string' ? course.code : ''),
        name: normalizeCourseName(course.name),
      });
    }
  }
  return instances;
}

function groupByCourseIdentity(instances) {
  const codesByName = new Map();
  for (const item of instances) {
    if (!item.code || !item.name) continue;
    if (!codesByName.has(item.name)) codesByName.set(item.name, new Set());
    codesByName.get(item.name).add(item.code);
  }

  const groups = new Map();
  for (const item of instances) {
    let key;
    if (item.code) {
      key = `c:${item.code}`;
    } else if (item.name) {
      const codes = codesByName.get(item.name);
      // Nama yang dipakai tepat satu kode berarti course yang sama; dua kode atau lebih ambigu.
      key = codes && codes.size === 1 ? `c:${[...codes][0]}` : `n:${item.name}`;
    } else {
      key = `u:${item.sequence}`;
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

function averageSemesterGpa(semesters) {
  if (!Array.isArray(semesters)) return null;
  const values = semesters
    .filter(isObject)
    .map(semester => toFiniteNumber(semester.gpa))
    .filter(value => value !== null && value > 0 && value <= 4);
  if (values.length === 0) return null;
  return round2(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/**
 * @returns {{ ipk: number|null, ipkMode: 'exact'|'estimate'|'none', sksLulus: number|null,
 *   countedCourses: number, incomplete: boolean, incompleteCount: number, repeatedCount: number }}
 */
export function computeAcademicStats(semesters) {
  const groups = groupByCourseIdentity(collectInstances(semesters));

  let weightedPoints = 0;
  let countedSks = 0;
  let passedSks = 0;
  let countedCourses = 0;
  let incompleteCount = 0;
  let repeatedCount = 0;

  for (const list of groups.values()) {
    if (list.length > 1) repeatedCount += 1;
    const graded = list.filter(item => hasGradeSignal(item.course));
    if (graded.length === 0) continue;

    const latest = graded.reduce((best, item) => (compareRecency(item, best) > 0 ? item : best));
    const sks = validSks(latest.course);
    const gradePoint = validGradePoint(latest.course);
    if (sks === null || gradePoint === null) {
      incompleteCount += 1;
      continue;
    }

    weightedPoints += sks * gradePoint;
    countedSks += sks;
    countedCourses += 1;
    if (gradePoint > 0) passedSks += sks;
  }

  const incomplete = incompleteCount > 0;

  if (countedCourses === 0) {
    const fallback = averageSemesterGpa(semesters);
    return {
      ipk: fallback,
      ipkMode: fallback === null ? 'none' : 'estimate',
      sksLulus: null,
      countedCourses,
      incomplete,
      incompleteCount,
      repeatedCount,
    };
  }

  return {
    ipk: round2(weightedPoints / countedSks),
    ipkMode: incomplete ? 'estimate' : 'exact',
    sksLulus: passedSks,
    countedCourses,
    incomplete,
    incompleteCount,
    repeatedCount,
  };
}

// ---------------------------------------------------------------- tugas

const dayKey = date => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Jumlah hari kalender lokal dari hari ini sampai tanggal target ('YYYY-MM-DD' atau ISO).
 * 0 = hari ini. Tanggal lalu, kosong, atau tidak valid menghasilkan null.
 */
export function daysUntilDate(value, now = new Date()) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const probe = new Date(year, month - 1, day);
  if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) return null;
  // UTC dipakai hanya untuk selisih kalender yang kebal pergantian DST.
  const days = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / MS_PER_DAY);
  return days >= 0 ? days : null;
}

/** Tanggal lokal dari 'YYYY-MM-DD' (tanpa pergeseran zona waktu UTC) atau string tanggal lain. */
function parseDeadlineKey(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(year, month - 1, day);
    const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    return valid ? dayKey(date) : null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : dayKey(parsed);
}

/**
 * Tugas aktif = belum selesai dan bertipe 'task'.
 * @returns {{ activeCount: number, overdueCount: number, todayCount: number,
 *   upcoming: Array<{ id: *, title: string, course: string, deadline: string, dueState: string }> }}
 */
export function summarizeTasks(tasks, now = new Date()) {
  const todayKey = dayKey(now);
  const active = (Array.isArray(tasks) ? tasks : [])
    .filter(task => isObject(task) && task.type === 'task' && !task.done)
    .map(task => {
      const key = parseDeadlineKey(task.deadline);
      let dueState = 'none';
      if (key !== null) dueState = key < todayKey ? 'overdue' : key === todayKey ? 'today' : 'upcoming';
      return {
        id: task.id,
        title: String(task.title ?? ''),
        course: String(task.course ?? ''),
        deadline: typeof task.deadline === 'string' ? task.deadline : '',
        dueState,
        sortKey: key,
      };
    });

  const sorted = [...active].sort((a, b) => {
    if (a.sortKey === null && b.sortKey === null) return 0;
    if (a.sortKey === null) return 1;
    if (b.sortKey === null) return -1;
    return a.sortKey - b.sortKey;
  });

  return {
    activeCount: active.length,
    overdueCount: active.filter(task => task.dueState === 'overdue').length,
    todayCount: active.filter(task => task.dueState === 'today').length,
    upcoming: sorted.slice(0, MAX_UPCOMING_TASKS).map(({ sortKey: _sortKey, ...task }) => task),
  };
}

// ---------------------------------------------------------------- jadwal

const normalizeDay = value => String(value ?? '').toLowerCase().replace(/['`’´]/g, '').trim();

function parseClock(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : null;
}

/**
 * Rel jadwal hari ini. Item bertanda waktu diurutkan jam mulai, lalu item tanpa jam valid.
 * markerIndex = jumlah kelas yang sudah mulai; garis "Sekarang" disisipkan di posisi itu.
 */
export function buildScheduleRail(courses, now = new Date()) {
  const today = DAY_NAMES[now.getDay()];
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todays = (Array.isArray(courses) ? courses : []).filter(
    course => isObject(course) && normalizeDay(course.day) === today,
  );

  const timed = [];
  const untimed = [];
  for (const course of todays) {
    const startMin = parseClock(course.timeStart);
    const endMin = parseClock(course.timeEnd);
    if (startMin !== null && endMin !== null && endMin > startMin) timed.push({ course, startMin, endMin });
    else untimed.push({ course, startMin: null, endMin: null });
  }
  timed.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  let nextAssigned = false;
  const seenKeys = new Map();
  const items = [...timed, ...untimed].map(entry => {
    let status = 'tanpa-jam';
    if (entry.startMin !== null) {
      if (entry.endMin <= nowMinutes) status = 'selesai';
      else if (entry.startMin <= nowMinutes) status = 'berlangsung';
      else if (!nextAssigned) {
        status = 'berikutnya';
        nextAssigned = true;
      } else status = 'nanti';
    }
    const base = String(entry.course.id ?? `${entry.course.name ?? ''}|${entry.course.timeStart ?? ''}`);
    const count = seenKeys.get(base) ?? 0;
    seenKeys.set(base, count + 1);
    return { key: count === 0 ? base : `${base}#${count}`, course: entry.course, startMin: entry.startMin, endMin: entry.endMin, status };
  });

  const next = items.find(item => item.status === 'berikutnya') ?? null;
  return {
    items,
    markerIndex: timed.filter(entry => entry.startMin <= nowMinutes).length,
    next,
    minutesUntilNext: next ? next.startMin - nowMinutes : null,
    nowMinutes,
  };
}

export function formatCountdown(minutes) {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) return '';
  const total = Math.floor(minutes);
  if (total === 0) return 'sebentar lagi';
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return `dalam ${[hours ? `${hours} j` : '', rest ? `${rest} m` : ''].filter(Boolean).join(' ')}`;
}

// ---------------------------------------------------------------- tren IPS dan kursus aktif

/** Titik tren IPS. Grafik hanya layak bila minimal empat semester ber-IPS. */
export function getTrendData(semesters) {
  if (!Array.isArray(semesters)) return { points: [], useChart: false };
  const points = semesters
    .filter(isObject)
    .map((semester, index) => {
      const ips = toFiniteNumber(semester.gpa);
      const number = semesterNumber(semester);
      return { semester, ips, number, index };
    })
    .filter(item => item.ips !== null && item.ips > 0 && item.ips <= 4)
    .sort(
      (a, b) =>
        (a.number ?? UNNUMBERED_SEMESTER_RANK) - (b.number ?? UNNUMBERED_SEMESTER_RANK) || a.index - b.index,
    )
    .map(item => ({
      name: String(item.semester.name ?? ''),
      label: item.number === null ? String(item.semester.name ?? '') : `Smt ${item.number}`,
      ips: item.ips,
    }));
  return { points, useChart: points.length >= MIN_TREND_POINTS };
}

const TREND_AXIS_MAX = 4;
const TREND_FALLBACK_DOMAIN = Object.freeze({ domain: [0, TREND_AXIS_MAX], ticks: [0, 1, 2, 3, 4] });

/**
 * Sumbu Y grafik IPS: batas bawah = max(0, floor(min x 2) / 2 - 0.5), batas atas 4.
 * Tick tiap 0.5 bila rentang <= 2, selain itu tiap 1, hanya pada kelipatan langkah di dalam rentang.
 */
export function getTrendDomain(points) {
  const values = (Array.isArray(points) ? points : [])
    .filter(isObject)
    .map(point => toFiniteNumber(point.ips))
    .filter(value => value !== null);
  if (values.length === 0) return { domain: [...TREND_FALLBACK_DOMAIN.domain], ticks: [...TREND_FALLBACK_DOMAIN.ticks] };

  const lower = Math.max(0, Math.floor(Math.min(...values) * 2) / 2 - 0.5);
  const step = TREND_AXIS_MAX - lower <= 2 ? 0.5 : 1;
  const ticks = [];
  for (let k = Math.ceil(lower / step); k * step <= TREND_AXIS_MAX; k += 1) ticks.push(k * step);
  return { domain: [lower, TREND_AXIS_MAX], ticks };
}

/** Mata kuliah pada semester berstatus current, dengan key stabil dan unik. */
export function listActiveCourses(semesters) {
  if (!Array.isArray(semesters)) return [];
  const seen = new Map();
  const result = [];
  for (const semester of semesters) {
    if (!isObject(semester) || semester.status !== 'current' || !Array.isArray(semester.courses)) continue;
    for (const course of semester.courses) {
      const isLegacyString = typeof course === 'string';
      if (!isLegacyString && !isObject(course)) continue;
      const name = isLegacyString ? course : String(course.name ?? '');
      const base = String(isLegacyString ? course : (course.id ?? name));
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      result.push({
        key: count === 0 ? base : `${base}#${count}`,
        name,
        sks: isLegacyString ? null : validSks(course),
        course,
      });
    }
  }
  return result;
}
