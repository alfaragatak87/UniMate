import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_USER_NAME, getProfileCompletion, isDefaultProfile } from '../src/utils/profileCompletion.js';

// Profil sintetis lengkap; tiap tes mengosongkan sebagian.
const FULL = {
  userName: 'Rani',
  fullName: 'Rani Contoh',
  nim: '2301010001',
  instansi: 'Kampus Contoh',
  jurusan: 'S1 Informatika',
  academicCalendar: { krs: '2026-09-01', uts: '2026-11-02', uas: '2027-01-11' },
};

test('profil bawaan pengguna baru: 0 dari 8, status merah, semua isian disebut berurutan', () => {
  const result = getProfileCompletion({ userName: DEFAULT_USER_NAME, fullName: '', nim: '', instansi: '', jurusan: '', academicCalendar: { krs: '', uts: '', uas: '', libur: '' } });
  assert.equal(result.filledFields, 0);
  assert.equal(result.totalFields, 8);
  assert.equal(result.status, 'red');
  assert.deepEqual(result.missing, ['Nama Singkat', 'Nama Lengkap', 'NIM', 'Asal Kampus', 'Program Studi', 'Kalender Awal Kuliah', 'Kalender UTS', 'Kalender UAS']);
});

test('profil lengkap: 8 dari 8, status hijau, tanpa isian kosong', () => {
  const result = getProfileCompletion(FULL);
  assert.deepEqual(result, { filledFields: 8, totalFields: 8, missing: [], status: 'green' });
});

test('sebagian terisi: status kuning; spasi saja dihitung kosong', () => {
  const result = getProfileCompletion({ ...FULL, nim: '   ', academicCalendar: { krs: '2026-09-01' } });
  assert.equal(result.filledFields, 5);
  assert.equal(result.status, 'yellow');
  assert.deepEqual(result.missing, ['NIM', 'Kalender UTS', 'Kalender UAS']);
});

test('input tidak lengkap atau tanpa kalender tidak melempar galat', () => {
  assert.equal(getProfileCompletion().filledFields, 0);
  assert.equal(getProfileCompletion({ ...FULL, academicCalendar: null }).filledFields, 5);
});

test('isDefaultProfile: benar hanya untuk nama bawaan atau kosong', () => {
  assert.equal(isDefaultProfile(DEFAULT_USER_NAME), true);
  assert.equal(isDefaultProfile(' Mahasiswa '), true);
  assert.equal(isDefaultProfile(''), true);
  assert.equal(isDefaultProfile(undefined), true);
  assert.equal(isDefaultProfile('Rani'), false);
});
