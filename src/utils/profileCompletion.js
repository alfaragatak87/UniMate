/*
 * Kelengkapan profil mahasiswa: satu sumber hitungan untuk halaman Profil, lencana profil, dan kartu sambutan Dashboard.
 * Fungsi murni, diuji tanpa DOM (tests/profile-completion.test.mjs).
 */

// Nama panggilan bawaan di AppContext (`profile_name`); selama masih ini, profil dianggap belum diisi.
export const DEFAULT_USER_NAME = 'Mahasiswa';

const filled = value => typeof value === 'string' && value.trim() !== '';

/*
 * Input: { userName, fullName, nim, instansi, jurusan, academicCalendar: { krs, uts, uas } }.
 * Output: { filledFields, totalFields, missing: label isian yang kosong (urutan tampil), status: 'red'|'yellow'|'green' }.
 */
export function getProfileCompletion({ userName, fullName, nim, instansi, jurusan, academicCalendar } = {}) {
  const calendar = academicCalendar ?? {};
  const fields = [
    ['Nama Singkat', filled(userName) && userName.trim() !== DEFAULT_USER_NAME],
    ['Nama Lengkap', filled(fullName)],
    ['NIM', filled(nim)],
    ['Asal Kampus', filled(instansi)],
    ['Program Studi', filled(jurusan)],
    ['Kalender Awal Kuliah', filled(calendar.krs)],
    ['Kalender UTS', filled(calendar.uts)],
    ['Kalender UAS', filled(calendar.uas)],
  ];
  const missing = fields.filter(([, ok]) => !ok).map(([label]) => label);
  const totalFields = fields.length;
  const filledFields = totalFields - missing.length;
  const status = filledFields === 0 ? 'red' : filledFields === totalFields ? 'green' : 'yellow';
  return { filledFields, totalFields, missing, status };
}

// Pengguna baru: nama panggilan belum pernah diganti dari bawaan.
export const isDefaultProfile = userName => !filled(userName) || userName.trim() === DEFAULT_USER_NAME;
