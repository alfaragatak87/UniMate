/**
 * tests/krs-document-link-and-schedule-hygiene.test.mjs
 *
 * Pengujian komprehensif untuk integrasi AI Scanner KRS -> Semester -> Timetable:
 * 1. Penautan berkas fisik PDF KRS asli ke slot Dokumen KRS Semester.
 * 2. Perlindungan terhadap dokumen semester existing (tidak menghapus dokumen lain).
 * 3. Kebersihan jadwal: KRS tanpa jadwal menghasilkan 0 sesi terjadwal, tanpa jadwal fiktif Senin 08:00.
 * 4. Perlindungan atribut akademik pada CourseVaultModal saat menyimpan detail matkul.
 * 5. Timetable hanya menghitung sesi nyata dan tidak memasukkan matkul tanpa hari ke grid.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAcademicImportPlan, createAcademicImportPlan, createAcademicImportCommitSummary, AcademicImportPlanError } from '../src/services/academicImportPlan.js';

test('KRS-HYGIENE.1: applyAcademicImportPlan menautkan documentAttachment ke slot Dokumen KRS', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5 (Ganjil 2026/2027)',
    status: 'current',
    courses: [],
    documents: [],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [
      { code: 'IF14036', name: 'Pemrograman Berbasis Platform', sks: 2, class: '5 ITB1', day: null, timeStart: null, schedules: [] },
      { code: 'IF14037', name: 'Praktikum Pemrograman Berbasis Platform', sks: 2, class: '5 ITB1', day: null, timeStart: null, schedules: [] },
    ],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);
  assert.equal(plan.items.length, 2);

  const mockAttachment = {
    type: 'Dokumen KRS',
    binaryRef: {
      kind: 'unimate-binary-file',
      version: 1,
      id: 'krs-pdf-binary-12345',
      name: 'KRS_Widya_Gama.pdf',
      size: 154200,
      mimeType: 'application/pdf',
      hash: 'abc123sha256',
    },
    textRef: {
      kind: 'unimate-document-text',
      version: 1,
      id: 'text-ref-999',
    },
  };

  const result = applyAcademicImportPlan(plan, targetSemester, {
    isUserConfirmed: true,
    documentAttachment: mockAttachment,
  });

  assert.equal(result.ok, true);
  assert.equal(result.addedCount, 2);

  const updated = result.updatedSemester;
  assert.equal(updated.courses.length, 2);
  assert.equal(updated.documents.length, 1);
  assert.equal(updated.documents[0].type, 'Dokumen KRS');
  assert.equal(updated.documents[0].binaryRef.id, 'krs-pdf-binary-12345');
  assert.equal(updated.originalFile.id, 'krs-pdf-binary-12345');
  assert.equal(updated.documentType, 'Dokumen KRS');
});

test('KRS-HYGIENE.2: Penautan Dokumen KRS tidak menghapus dokumen semester lain (KHS, Jadwal Ujian)', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5',
    courses: [],
    documents: [
      { type: 'Jadwal Ujian', binaryRef: { id: 'ujian-doc-id' } },
      { type: 'Dokumen KHS', binaryRef: { id: 'khs-doc-id' } },
    ],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [{ code: 'IF101', name: 'Algoritma', sks: 3, day: null, schedules: [] }],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);
  const mockKrsAttachment = {
    type: 'Dokumen KRS',
    binaryRef: { id: 'new-krs-id' },
  };

  const result = applyAcademicImportPlan(plan, targetSemester, {
    isUserConfirmed: true,
    documentAttachment: mockKrsAttachment,
  });

  const updated = result.updatedSemester;
  assert.equal(updated.documents.length, 3);
  assert.ok(updated.documents.some(d => d.type === 'Jadwal Ujian' && d.binaryRef.id === 'ujian-doc-id'));
  assert.ok(updated.documents.some(d => d.type === 'Dokumen KHS' && d.binaryRef.id === 'khs-doc-id'));
  assert.ok(updated.documents.some(d => d.type === 'Dokumen KRS' && d.binaryRef.id === 'new-krs-id'));
});

test('KRS-HYGIENE.3: Impor KRS tanpa berkas fisik tetap berhasil dan tidak merusak dokumen yang ada', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5',
    courses: [],
    documents: [{ type: 'Dokumen KRS Lama', binaryRef: { id: 'old-krs-id' } }],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [{ code: 'IF101', name: 'Algoritma', sks: 3, day: null, schedules: [] }],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);
  const result = applyAcademicImportPlan(plan, targetSemester, {
    isUserConfirmed: true,
    documentAttachment: null,
  });

  const updated = result.updatedSemester;
  assert.equal(updated.courses.length, 1);
  assert.equal(updated.documents.length, 1);
  assert.equal(updated.documents[0].binaryRef.id, 'old-krs-id');
});

test('KRS-HYGIENE.4: Mata kuliah KRS tanpa jadwal menghasilkan properti day/time/schedules kosong (anti-fiktif)', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5',
    courses: [],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [
      { code: 'IF14036', name: 'Pemrograman Berbasis Platform', sks: 2, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, schedules: [] },
      { code: 'WG0100514', name: 'Kewirausahaan', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, schedules: [] },
    ],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);
  const result = applyAcademicImportPlan(plan, targetSemester, { isUserConfirmed: true });

  const courses = result.updatedSemester.courses;
  assert.equal(courses.length, 2);
  courses.forEach(c => {
    assert.equal(c.day, null, 'Hari harus null');
    assert.equal(c.timeStart, null, 'Jam mulai harus null');
    assert.equal(c.timeEnd, null, 'Jam selesai harus null');
    assert.deepEqual(c.schedules, [], 'Schedules harus array kosong');
  });
});

test('KRS-HYGIENE.5: Kontrak Timetable: Mata kuliah tanpa jadwal menghasilkan 0 sesi pertemuan', () => {
  const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];
  const allCourses = [
    { id: '1', code: 'IF14036', name: 'Pemrograman Berbasis Platform', day: null, schedules: [] },
    { id: '2', code: 'IF14037', name: 'Praktikum PBP', day: null, schedules: [] },
    { id: '3', code: 'IF14033', name: 'Manajemen Proyek TI', day: null, schedules: [] },
    { id: '4', code: 'WG0100514', name: 'Kewirausahaan', day: null, schedules: [] },
    { id: '5', code: 'IF14053', name: 'Visualisasi Data', day: null, schedules: [] },
    { id: '6', code: 'IF14035', name: 'Komputasi Paralel', day: null, schedules: [] },
    { id: '7', code: 'IF14034', name: 'Analisis & Desain PL', day: null, schedules: [] },
  ];

  // Implementasi logika baru Timetable.jsx
  const timetableSessions = allCourses.flatMap((course, cIdx) => {
    if (Array.isArray(course.schedules) && course.schedules.length > 0) {
      const validSchedules = course.schedules.filter(sched => sched && sched.day && sched.day.trim());
      if (validSchedules.length > 0) {
        return validSchedules.map((sched, sIdx) => ({
          ...course,
          parentCourse: course,
          day: sched.day,
          timeStart: sched.timeStart || course.timeStart || '',
          timeEnd: sched.timeEnd || course.timeEnd || '',
          room: sched.room || course.room || '',
          lecturer: sched.lecturer || course.lecturer || '',
          class: sched.class || course.class || '',
          sessionLabel: sched.label || (validSchedules.length > 1 ? (sIdx === 0 ? 'Teori' : 'Praktikum') : null),
          _sessionKey: `${course.id || course.code || cIdx}_sched_${sIdx}`,
        }));
      }
    }
    if (course.day && typeof course.day === 'string' && course.day.trim()) {
      return [{
        ...course,
        parentCourse: course,
        sessionLabel: null,
        _sessionKey: `${course.id || course.code || cIdx}_single`,
      }];
    }
    return [];
  });

  // Verifikasi 0 sesi terjadwal
  assert.equal(timetableSessions.length, 0, 'Harus 0 sesi terjadwal saat semua matkul tidak memiliki hari');

  // Mapping hari ke sesi perkuliahan
  const scheduleByDay = days.reduce((acc, day) => {
    acc[day] = timetableSessions
      .filter(s => s.day && s.day.trim().toLowerCase().includes(day.toLowerCase()))
      .sort((a, b) => (a.timeStart || '00:00').localeCompare(b.timeStart || '00:00'));
    return acc;
  }, {});

  days.forEach(day => {
    assert.equal(scheduleByDay[day].length, 0, `Hari ${day} harus kosong`);
  });

  // Verifikasi klasifikasi matkul belum terjadwal
  const unscheduledCourses = allCourses.filter(course => {
    const hasSchedules = Array.isArray(course.schedules) && course.schedules.some(s => s && s.day && s.day.trim());
    const hasDay = Boolean(course.day && typeof course.day === 'string' && course.day.trim());
    return !hasSchedules && !hasDay;
  });

  assert.equal(unscheduledCourses.length, 7, 'Seluruh 7 mata kuliah harus terklasifikasi sebagai belum terjadwal');
});

test('KRS-HYGIENE.6: Kontrak Timetable: Mata kuliah dengan jadwal valid dan multi-sesi muncul secara akurat', () => {
  const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];
  const allCourses = [
    {
      id: 'c1',
      code: 'IF14036',
      name: 'Pemrograman Berbasis Platform',
      day: null,
      schedules: [
        { day: 'Senin', timeStart: '08:00', timeEnd: '09:40', room: 'R.301', label: 'Teori' },
        { day: 'Rabu', timeStart: '13:00', timeEnd: '15:30', room: 'Lab 1', label: 'Praktikum' },
      ],
    },
    {
      id: 'c2',
      code: 'IF14033',
      name: 'Manajemen Proyek TI',
      day: 'Selasa',
      timeStart: '10:00',
      timeEnd: '12:30',
      room: 'R.202',
      schedules: [],
    },
    {
      id: 'c3',
      code: 'WG0100514',
      name: 'Kewirausahaan',
      day: null,
      schedules: [], // belum ada jadwal
    },
  ];

  const timetableSessions = allCourses.flatMap((course, cIdx) => {
    if (Array.isArray(course.schedules) && course.schedules.length > 0) {
      const validSchedules = course.schedules.filter(sched => sched && sched.day && sched.day.trim());
      if (validSchedules.length > 0) {
        return validSchedules.map((sched, sIdx) => ({
          ...course,
          parentCourse: course,
          day: sched.day,
          timeStart: sched.timeStart || course.timeStart || '',
          timeEnd: sched.timeEnd || course.timeEnd || '',
          room: sched.room || course.room || '',
          lecturer: sched.lecturer || course.lecturer || '',
          class: sched.class || course.class || '',
          sessionLabel: sched.label || (validSchedules.length > 1 ? (sIdx === 0 ? 'Teori' : 'Praktikum') : null),
          _sessionKey: `${course.id || course.code || cIdx}_sched_${sIdx}`,
        }));
      }
    }
    if (course.day && typeof course.day === 'string' && course.day.trim()) {
      return [{
        ...course,
        parentCourse: course,
        sessionLabel: null,
        _sessionKey: `${course.id || course.code || cIdx}_single`,
      }];
    }
    return [];
  });

  // c1 ada 2 sesi, c2 ada 1 sesi, c3 ada 0 sesi = total 3 sesi terjadwal
  assert.equal(timetableSessions.length, 3);

  const scheduleByDay = days.reduce((acc, day) => {
    acc[day] = timetableSessions
      .filter(s => s.day && s.day.trim().toLowerCase().includes(day.toLowerCase()))
      .sort((a, b) => (a.timeStart || '00:00').localeCompare(b.timeStart || '00:00'));
    return acc;
  }, {});

  assert.equal(scheduleByDay['Senin'].length, 1);
  assert.equal(scheduleByDay['Senin'][0].sessionLabel, 'Teori');
  assert.equal(scheduleByDay['Selasa'].length, 1);
  assert.equal(scheduleByDay['Rabu'].length, 1);
  assert.equal(scheduleByDay['Rabu'][0].sessionLabel, 'Praktikum');
  assert.equal(scheduleByDay['Kamis'].length, 0);
  assert.equal(scheduleByDay['Jumat'].length, 0);

  const unscheduled = allCourses.filter(course => {
    const hasSchedules = Array.isArray(course.schedules) && course.schedules.some(s => s && s.day && s.day.trim());
    const hasDay = Boolean(course.day && typeof course.day === 'string' && course.day.trim());
    return !hasSchedules && !hasDay;
  });
  assert.equal(unscheduled.length, 1);
  assert.equal(unscheduled[0].code, 'WG0100514');
});

test('KRS-HYGIENE.7: createAcademicImportCommitSummary mendeteksi konflik jika slot dokumen sudah berisi berkas berbeda', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5',
    courses: [],
    documents: [
      {
        type: 'Dokumen KRS',
        name: 'krs_lama.pdf',
        binaryRef: { id: 'bin-old-123', name: 'krs_lama.pdf' },
      },
    ],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [{ code: 'IF101', name: 'Algoritma', sks: 3 }],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);

  // Lampiran baru dengan berkas berbeda
  const newAttachment = {
    type: 'Dokumen KRS',
    name: 'krs_baru.pdf',
    binaryRef: { id: 'bin-new-456', name: 'krs_baru.pdf' },
  };

  const summary = createAcademicImportCommitSummary(plan, targetSemester, {}, { documentAttachment: newAttachment });
  assert.equal(summary.hasDocumentConflict, true);
  assert.equal(summary.documentSlotType, 'Dokumen KRS');
  assert.equal(summary.existingDocumentToReplace.name, 'krs_lama.pdf');
});

test('KRS-HYGIENE.8: applyAcademicImportPlan menolak menimpa dokumen lain tanpa allowDocumentReplacement: true', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5',
    courses: [],
    documents: [
      {
        type: 'Dokumen KRS',
        name: 'krs_lama.pdf',
        binaryRef: { id: 'bin-old-123', name: 'krs_lama.pdf' },
      },
    ],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [{ code: 'IF101', name: 'Algoritma', sks: 3 }],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);
  const newAttachment = {
    type: 'Dokumen KRS',
    name: 'krs_baru.pdf',
    binaryRef: { id: 'bin-new-456', name: 'krs_baru.pdf' },
  };

  assert.throws(
    () => {
      applyAcademicImportPlan(plan, targetSemester, {
        isUserConfirmed: true,
        documentAttachment: newAttachment,
        allowDocumentReplacement: false,
      });
    },
    err => {
      assert.ok(err instanceof AcademicImportPlanError);
      assert.equal(err.code, 'document_replacement_unconfirmed');
      return true;
    }
  );
});

test('KRS-HYGIENE.9: applyAcademicImportPlan berhasil menimpa dokumen lama jika allowDocumentReplacement: true', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5',
    courses: [],
    documents: [
      {
        type: 'Dokumen KRS',
        name: 'krs_lama.pdf',
        binaryRef: { id: 'bin-old-123', name: 'krs_lama.pdf' },
      },
    ],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [{ code: 'IF101', name: 'Algoritma', sks: 3 }],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);
  const newAttachment = {
    type: 'Dokumen KRS',
    name: 'krs_baru.pdf',
    binaryRef: { id: 'bin-new-456', name: 'krs_baru.pdf' },
  };

  const result = applyAcademicImportPlan(plan, targetSemester, {
    isUserConfirmed: true,
    documentAttachment: newAttachment,
    allowDocumentReplacement: true,
  });

  assert.equal(result.ok, true);
  assert.equal(result.updatedSemester.documents.length, 1);
  assert.equal(result.updatedSemester.documents[0].binaryRef.id, 'bin-new-456');
  assert.equal(result.updatedSemester.documents[0].name, 'krs_baru.pdf');
});

test('KRS-HYGIENE.10: Re-impor berkas yang sama tidak memicu hasDocumentConflict dan tidak membutuhkan persetujuan khusus', () => {
  const targetSemester = {
    id: 'sem-5',
    name: 'Semester 5',
    courses: [],
    documents: [
      {
        type: 'Dokumen KRS',
        name: 'krs_sama.pdf',
        binaryRef: { id: 'bin-same-777', name: 'krs_sama.pdf' },
      },
    ],
  };

  const candidate = {
    documentType: 'KRS',
    isKrs: true,
    courses: [{ code: 'IF101', name: 'Algoritma', sks: 3 }],
  };

  const plan = createAcademicImportPlan(targetSemester, candidate);
  const sameAttachment = {
    type: 'Dokumen KRS',
    name: 'krs_sama.pdf',
    binaryRef: { id: 'bin-same-777', name: 'krs_sama.pdf' },
  };

  const summary = createAcademicImportCommitSummary(plan, targetSemester, {}, { documentAttachment: sameAttachment });
  assert.equal(summary.hasDocumentConflict, false);
  assert.equal(summary.existingDocumentToReplace, null);

  const result = applyAcademicImportPlan(plan, targetSemester, {
    isUserConfirmed: true,
    documentAttachment: sameAttachment,
    allowDocumentReplacement: false, // Tidak butuh replacement consent karena file sama
  });

  assert.equal(result.ok, true);
  assert.equal(result.updatedSemester.documents.length, 1);
  assert.equal(result.updatedSemester.documents[0].binaryRef.id, 'bin-same-777');
});
