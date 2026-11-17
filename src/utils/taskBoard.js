/*
 * Logika murni halaman Tasks & Files: kolom kanban, urutan, ringkasan, dan tenggat.
 * Tanpa React, tanpa penyimpanan, tanpa mutasi masukan. Bentuk data college_tasks tidak diubah.
 */

export const TASK_COLUMNS = Object.freeze([
  Object.freeze({ id: 'todo', title: 'Belum Mulai', shortTitle: 'Belum' }),
  Object.freeze({ id: 'in_progress', title: 'Sedang Dikerjakan', shortTitle: 'Dikerjakan' }),
  Object.freeze({ id: 'waiting', title: 'Tunggu Teman', shortTitle: 'Menunggu' }),
  Object.freeze({ id: 'done', title: 'Selesai', shortTitle: 'Selesai' }),
]);

export const ITEM_TYPES = Object.freeze(['task', 'event', 'file']);

const COLUMN_IDS = TASK_COLUMNS.map(column => column.id);
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const isObject = value => value !== null && typeof value === 'object';

/** Tipe item yang sah. Nilai tab 'all' atau nilai asing menjadi 'task' supaya tidak tersimpan ke data. */
export function normalizeItemType(type) {
  return ITEM_TYPES.includes(type) ? type : 'task';
}

/**
 * Kolom kanban sebuah tugas. `done` selalu menang (data lama bisa punya done: true dengan status 'todo'),
 * dan status kosong atau tidak dikenal jatuh ke 'todo' supaya tugas tidak pernah hilang dari papan.
 */
export function resolveTaskColumn(task) {
  if (!isObject(task)) return 'todo';
  if (task.done === true || task.status === 'done') return 'done';
  return COLUMN_IDS.includes(task.status) ? task.status : 'todo';
}

/** Salinan tugas dengan status baru; `done` ikut diselaraskan. Status asing: tugas dikembalikan apa adanya. */
export function applyTaskStatus(task, status) {
  if (!isObject(task) || !COLUMN_IDS.includes(status)) return task;
  return { ...task, status, done: status === 'done' };
}

/** Tandai selesai, atau buka kembali ke 'Belum Mulai'. */
export function toggleTaskDone(task) {
  return applyTaskStatus(task, resolveTaskColumn(task) === 'done' ? 'todo' : 'done');
}

/** Tanggal lokal dari awalan 'YYYY-MM-DD' (bukan UTC, jadi tidak bergeser di zona waktu mana pun). */
export function parseLocalDate(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return valid ? date : null;
}

const calendarDayNumber = date => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY);

/**
 * Keadaan tenggat relatif terhadap hari ini.
 * @returns {{ state: 'overdue'|'today'|'upcoming'|'none', days: number|null, label: string }}
 */
export function describeDue(deadline, now = new Date()) {
  const date = parseLocalDate(deadline);
  if (!date) return { state: 'none', days: null, label: '' };
  const days = calendarDayNumber(date) - calendarDayNumber(now);
  if (days < 0) return { state: 'overdue', days, label: `Terlambat ${-days} hari` };
  if (days === 0) return { state: 'today', days, label: 'Hari ini' };
  if (days === 1) return { state: 'upcoming', days, label: 'Besok' };
  return { state: 'upcoming', days, label: `${days} hari lagi` };
}

/** Urutan daftar: belum selesai dulu, tenggat terdekat dulu, tanpa tenggat di akhir. Mengembalikan array baru. */
export function sortBoardItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter(isObject)
    .map((item, index) => ({ item, index, time: parseLocalDate(item.deadline)?.getTime() ?? null }))
    .sort((a, b) => {
      const aDone = a.item.done === true;
      const bDone = b.item.done === true;
      if (aDone !== bDone) return aDone ? 1 : -1;
      if (a.time === null && b.time === null) return a.index - b.index;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time - b.time || a.index - b.index;
    })
    .map(entry => entry.item);
}

/** Tugas (tipe 'task') per kolom kanban. Setiap tugas masuk tepat satu kolom. */
export function groupTasksByColumn(tasks) {
  const grouped = Object.fromEntries(COLUMN_IDS.map(id => [id, []]));
  if (!Array.isArray(tasks)) return grouped;
  for (const task of tasks) {
    if (!isObject(task) || task.type !== 'task') continue;
    grouped[resolveTaskColumn(task)].push(task);
  }
  return grouped;
}

/** Jumlah item per tab. Item bertipe lama di luar tiga tipe sah hanya terhitung di 'all'. */
export function countItemsByType(tasks) {
  const counts = { all: 0, task: 0, event: 0, file: 0 };
  if (!Array.isArray(tasks)) return counts;
  for (const item of tasks) {
    if (!isObject(item)) continue;
    counts.all += 1;
    if (ITEM_TYPES.includes(item.type)) counts[item.type] += 1;
  }
  return counts;
}

/** Ringkasan tugas untuk kepala halaman. `progress` = selesai / total (0 bila belum ada tugas). */
export function summarizeBoard(tasks, now = new Date()) {
  const summary = { total: 0, done: 0, active: 0, overdue: 0, today: 0, progress: 0 };
  if (!Array.isArray(tasks)) return summary;
  for (const task of tasks) {
    if (!isObject(task) || task.type !== 'task') continue;
    summary.total += 1;
    if (resolveTaskColumn(task) === 'done') {
      summary.done += 1;
      continue;
    }
    summary.active += 1;
    const { state } = describeDue(task.deadline, now);
    if (state === 'overdue') summary.overdue += 1;
    if (state === 'today') summary.today += 1;
  }
  summary.progress = summary.total === 0 ? 0 : summary.done / summary.total;
  return summary;
}
