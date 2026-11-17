import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TASK_COLUMNS,
  ITEM_TYPES,
  normalizeItemType,
  resolveTaskColumn,
  applyTaskStatus,
  toggleTaskDone,
  parseLocalDate,
  describeDue,
  sortBoardItems,
  groupTasksByColumn,
  countItemsByType,
  summarizeBoard,
} from '../src/utils/taskBoard.js';

// Semua data di berkas ini sintetis.
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

const NOW = new Date(2026, 10, 16, 9, 30); // Senin, 16 November 2026 (waktu lokal)

test('TASK_COLUMNS mempertahankan empat kolom dan urutannya', () => {
  assert.deepEqual(TASK_COLUMNS.map(column => column.id), ['todo', 'in_progress', 'waiting', 'done']);
  assert.deepEqual(ITEM_TYPES, ['task', 'event', 'file']);
});

test('normalizeItemType: tipe tab "all" atau nilai asing menjadi task', () => {
  assert.equal(normalizeItemType('all'), 'task');
  assert.equal(normalizeItemType(undefined), 'task');
  assert.equal(normalizeItemType(''), 'task');
  assert.equal(normalizeItemType('event'), 'event');
  assert.equal(normalizeItemType('file'), 'file');
  assert.equal(normalizeItemType('task'), 'task');
});

test('resolveTaskColumn: done selalu menang, status asing atau kosong jatuh ke todo', () => {
  assert.equal(resolveTaskColumn({ status: 'in_progress', done: false }), 'in_progress');
  assert.equal(resolveTaskColumn({ status: 'waiting', done: false }), 'waiting');
  assert.equal(resolveTaskColumn({ status: 'done', done: false }), 'done');
  assert.equal(resolveTaskColumn({ status: 'todo', done: true }), 'done');
  assert.equal(resolveTaskColumn({ done: true }), 'done');
  assert.equal(resolveTaskColumn({ done: false }), 'todo');
  assert.equal(resolveTaskColumn({}), 'todo');
  assert.equal(resolveTaskColumn({ status: 'arsip-lama', done: false }), 'todo');
  assert.equal(resolveTaskColumn(null), 'todo');
});

test('applyTaskStatus: menyelaraskan status dan done tanpa memutasi masukan', () => {
  const task = deepFreeze({ id: 1, title: 'Laporan', status: 'todo', done: false, course: 'Basis Data' });
  assert.deepEqual(applyTaskStatus(task, 'done'), { id: 1, title: 'Laporan', status: 'done', done: true, course: 'Basis Data' });
  assert.deepEqual(applyTaskStatus(task, 'waiting'), { id: 1, title: 'Laporan', status: 'waiting', done: false, course: 'Basis Data' });
  // Status asing tidak diterima: tugas dikembalikan apa adanya.
  assert.equal(applyTaskStatus(task, 'entah'), task);
});

test('toggleTaskDone: selesai <-> belum mulai', () => {
  const open = deepFreeze({ id: 2, status: 'in_progress', done: false });
  const closed = toggleTaskDone(open);
  assert.equal(closed.status, 'done');
  assert.equal(closed.done, true);
  const reopened = toggleTaskDone(deepFreeze({ id: 2, status: 'done', done: true }));
  assert.equal(reopened.status, 'todo');
  assert.equal(reopened.done, false);
  // Data lama: done true dengan status todo dianggap selesai, jadi dibuka kembali.
  assert.equal(toggleTaskDone(deepFreeze({ id: 3, status: 'todo', done: true })).done, false);
});

test('parseLocalDate: YYYY-MM-DD dibaca sebagai tanggal lokal, bukan UTC', () => {
  const date = parseLocalDate('2026-11-01');
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 10);
  assert.equal(date.getDate(), 1);
  assert.equal(date.getHours(), 0);
  assert.equal(parseLocalDate(''), null);
  assert.equal(parseLocalDate(null), null);
  assert.equal(parseLocalDate('2026-02-31'), null);
  assert.equal(parseLocalDate('minggu depan'), null);
});

test('describeDue: keadaan dan label tenggat', () => {
  assert.deepEqual(describeDue('2026-11-14', NOW), { state: 'overdue', days: -2, label: 'Terlambat 2 hari' });
  assert.deepEqual(describeDue('2026-11-15', NOW), { state: 'overdue', days: -1, label: 'Terlambat 1 hari' });
  assert.deepEqual(describeDue('2026-11-16', NOW), { state: 'today', days: 0, label: 'Hari ini' });
  assert.deepEqual(describeDue('2026-11-17', NOW), { state: 'upcoming', days: 1, label: 'Besok' });
  assert.deepEqual(describeDue('2026-11-19', NOW), { state: 'upcoming', days: 3, label: '3 hari lagi' });
  assert.deepEqual(describeDue('', NOW), { state: 'none', days: null, label: '' });
  assert.deepEqual(describeDue(undefined, NOW), { state: 'none', days: null, label: '' });
  // Teks bebas hasil scan tidak ditebak: tanpa keadaan, tanpa label.
  assert.deepEqual(describeDue('Pertemuan ke-5', NOW), { state: 'none', days: null, label: '' });
});

test('sortBoardItems: tidak memutasi, selesai di bawah, tanpa tenggat di akhir', () => {
  const items = deepFreeze([
    { id: 1, title: 'Tanpa tenggat', deadline: '', done: false },
    { id: 2, title: 'Selesai lebih awal', deadline: '2026-11-01', done: true },
    { id: 3, title: 'Minggu depan', deadline: '2026-11-23', done: false },
    { id: 4, title: 'Lusa', deadline: '2026-11-18', done: false },
    { id: 5, title: 'Teks bebas', deadline: 'Pertemuan ke-5', done: false },
  ]);
  const sorted = sortBoardItems(items);
  assert.deepEqual(sorted.map(item => item.id), [4, 3, 1, 5, 2]);
  assert.notEqual(sorted, items);
  assert.deepEqual(items.map(item => item.id), [1, 2, 3, 4, 5]);
  assert.deepEqual(sortBoardItems(null), []);
});

test('groupTasksByColumn: hanya tipe task, tiap tugas tepat di satu kolom', () => {
  const tasks = deepFreeze([
    { id: 1, type: 'task', status: 'todo', done: false },
    { id: 2, type: 'task', status: 'in_progress', done: false },
    { id: 3, type: 'task', status: 'waiting', done: false },
    { id: 4, type: 'task', status: 'done', done: true },
    { id: 5, type: 'task', done: false },
    { id: 6, type: 'task', status: 'tak-dikenal', done: false },
    { id: 7, type: 'task', status: 'todo', done: true },
    { id: 8, type: 'event', deadline: '2026-11-20' },
    { id: 9, type: 'file' },
    null,
  ]);
  const grouped = groupTasksByColumn(tasks);
  assert.deepEqual(grouped.todo.map(task => task.id), [1, 5, 6]);
  assert.deepEqual(grouped.in_progress.map(task => task.id), [2]);
  assert.deepEqual(grouped.waiting.map(task => task.id), [3]);
  assert.deepEqual(grouped.done.map(task => task.id), [4, 7]);
  const total = Object.values(grouped).reduce((sum, list) => sum + list.length, 0);
  assert.equal(total, 7);
  assert.deepEqual(groupTasksByColumn(undefined), { todo: [], in_progress: [], waiting: [], done: [] });
});

test('countItemsByType: jumlah per tab, tipe lama "all" hanya terhitung di Semua', () => {
  const counts = countItemsByType([
    { type: 'task' }, { type: 'task' }, { type: 'event' }, { type: 'file' }, { type: 'all' }, null,
  ]);
  assert.deepEqual(counts, { all: 5, task: 2, event: 1, file: 1 });
  assert.deepEqual(countItemsByType(null), { all: 0, task: 0, event: 0, file: 0 });
});

test('summarizeBoard: ringkasan tugas (bukan agenda atau arsip)', () => {
  const summary = summarizeBoard([
    { type: 'task', status: 'todo', done: false, deadline: '2026-11-14' },
    { type: 'task', status: 'in_progress', done: false, deadline: '2026-11-16' },
    { type: 'task', status: 'waiting', done: false, deadline: '2026-11-25' },
    { type: 'task', status: 'todo', done: false, deadline: '' },
    { type: 'task', status: 'done', done: true, deadline: '2026-11-01' },
    { type: 'event', deadline: '2026-11-10' },
    { type: 'file' },
  ], NOW);
  assert.deepEqual(summary, { total: 5, done: 1, active: 4, overdue: 1, today: 1, progress: 0.2 });
  assert.deepEqual(summarizeBoard([], NOW), { total: 0, done: 0, active: 0, overdue: 0, today: 0, progress: 0 });
  assert.deepEqual(summarizeBoard(null, NOW), { total: 0, done: 0, active: 0, overdue: 0, today: 0, progress: 0 });
});
