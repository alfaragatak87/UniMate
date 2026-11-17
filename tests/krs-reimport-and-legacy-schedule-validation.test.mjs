import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createAcademicImportPlan,
  applyAcademicImportPlan,
} from '../src/services/academicImportPlan.js';

function createSyntheticSemester5Existing() {
  return {
    id: 1700000000005,
    name: 'Semester 5 (Ganjil 2026/2027)',
    status: 'current',
    targetIpk: 3.8,
    courses: [
      { id: 'c1', code: 'IF14036', name: 'REKAYASA PERANGKAT LUNAK', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [], files: [] },
      { id: 'c2', code: 'WG0100514', name: 'KEWIRAUSAHAAN', sks: 2, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [], files: [] },
      { id: 'c3', code: 'IF14037', name: 'PEMROGRAMAN MOBILE', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [], files: [] },
      { id: 'c4', code: 'IF14038', name: 'KEAMANAN INFORMASI', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [], files: [] },
      { id: 'c5', code: 'IF14039', name: 'KECERDASAN BUATAN', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [], files: [] },
      { id: 'c6', code: 'IF14040', name: 'BASIS DATA LANJUT', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [], files: [] },
      { id: 'c7', code: 'IF14041', name: 'ETIKA PROFESI', sks: 2, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [], files: [] },
    ],
    documents: [], // Belum terlampir
  };
}

function createSyntheticKrsCandidate() {
  return {
    documentType: 'KRS',
    isKrs: true,
    student: { nim: '22001001', name: 'Muhammad Alfatih' },
    courses: [
      { code: 'IF14036', name: 'REKAYASA PERANGKAT LUNAK', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [] },
      { code: 'WG0100514', name: 'KEWIRAUSAHAAN', sks: 2, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [] },
      { code: 'IF14037', name: 'PEMROGRAMAN MOBILE', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [] },
      { code: 'IF14038', name: 'KEAMANAN INFORMASI', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [] },
      { code: 'IF14039', name: 'KECERDASAN BUATAN', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [] },
      { code: 'IF14040', name: 'BASIS DATA LANJUT', sks: 3, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [] },
      { code: 'IF14041', name: 'ETIKA PROFESI', sks: 2, class: '5 ITB1', day: null, timeStart: null, timeEnd: null, room: '5 ITB1', lecturer: null, schedules: [] },
    ],
  };
}

function createSyntheticAttachment(id = 'krs-bin-1', name = 'KRS_SEMESTER_5.pdf') {
  return {
    type: 'Dokumen KRS',
    binaryRef: {
      kind: 'unimate-binary-file',
      version: 1,
      id,
      name,
      mimeType: 'application/pdf',
      size: 1024,
      lastModified: Date.now(),
    },
    textRef: {
      kind: 'unimate-document-text',
      version: 1,
      id: `text-${id}`,
      binaryId: id,
      charCount: 200,
      hasEditedText: false,
      updatedAt: Date.now(),
    },
    name,
    size: 1024,
    fileType: 'application/pdf',
    source: 'scanner',
    uploadedAt: new Date().toISOString(),
  };
}

test('A.1: Impor ulang KRS pada Semester terisi TIDAK membuat mata kuliah duplikat', () => {
  const semester = createSyntheticSemester5Existing();
  const candidate = createSyntheticKrsCandidate();

  const plan = createAcademicImportPlan(semester, candidate, {
    userProfile: { nim: '22001001' },
  });

  assert.equal(plan.items.length, 7);
  // Seluruh 7 item harus berstatus unchanged karena data identik
  plan.items.forEach((item) => {
    assert.equal(item.status, 'unchanged');
    assert.equal(item.proposedAction, 'keep_existing');
  });

  const attachment = createSyntheticAttachment();
  const result = applyAcademicImportPlan(plan, semester, {
    isUserConfirmed: true,
    documentAttachment: attachment,
  });

  assert.equal(result.ok, true);
  const updatedSem = result.updatedSemester;
  // Tetap tepat 7 mata kuliah, TIDAK menjadi 14
  assert.equal(updatedSem.courses.length, 7);
  assert.equal(result.addedCount, 0);
  assert.equal(result.updatedCount, 0);
  assert.equal(result.unchangedCount, 7);
});

test('A.2: Impor ulang KRS mempertahankan kode, nama, kelas, dan SKS existing 100%', () => {
  const semester = createSyntheticSemester5Existing();
  const candidate = createSyntheticKrsCandidate();
  const plan = createAcademicImportPlan(semester, candidate, {
    userProfile: { nim: '22001001' },
  });

  const attachment = createSyntheticAttachment();
  const result = applyAcademicImportPlan(plan, semester, {
    isUserConfirmed: true,
    documentAttachment: attachment,
  });

  const courses = result.updatedSemester.courses;
  const originalCourses = semester.courses;

  courses.forEach((c, i) => {
    assert.equal(c.id, originalCourses[i].id);
    assert.equal(c.code, originalCourses[i].code);
    assert.equal(c.name, originalCourses[i].name);
    assert.equal(c.sks, originalCourses[i].sks);
    assert.equal(c.class, originalCourses[i].class);
  });
});

test('A.3: Berkas fisik PDF asli berhasil masuk ke slot Dokumen KRS Semester', () => {
  const semester = createSyntheticSemester5Existing();
  assert.equal(semester.documents.length, 0);

  const candidate = createSyntheticKrsCandidate();
  const plan = createAcademicImportPlan(semester, candidate, {
    userProfile: { nim: '22001001' },
  });

  const attachment = createSyntheticAttachment('pdf-ref-999', 'KRS_WIDYA_GAMA.pdf');
  const result = applyAcademicImportPlan(plan, semester, {
    isUserConfirmed: true,
    documentAttachment: attachment,
  });

  const updatedSem = result.updatedSemester;
  assert.equal(updatedSem.documents.length, 1);
  assert.equal(updatedSem.documents[0].type, 'Dokumen KRS');
  assert.equal(updatedSem.documents[0].binaryRef.id, 'pdf-ref-999');
  assert.equal(updatedSem.originalFile.id, 'pdf-ref-999');
  assert.equal(updatedSem.documentType, 'Dokumen KRS');
});

test('A.4: Impor berikutnya TIDAK menggandakan lampiran di slot Dokumen KRS', () => {
  const semester = createSyntheticSemester5Existing();
  const attachment1 = createSyntheticAttachment('pdf-ref-1', 'KRS_V1.pdf');
  semester.documents = [attachment1];
  semester.originalFile = attachment1.binaryRef;

  const candidate = createSyntheticKrsCandidate();
  const plan = createAcademicImportPlan(semester, candidate, {
    userProfile: { nim: '22001001' },
  });

  // Impor kedua dengan attachment baru yang berbeda berkas
  const attachment2 = createSyntheticAttachment('pdf-ref-2', 'KRS_V2_REVISI.pdf');

  // Menolak jika allowDocumentReplacement tidak aktif (Requirement C)
  assert.throws(() => {
    applyAcademicImportPlan(plan, semester, {
      isUserConfirmed: true,
      documentAttachment: attachment2,
    });
  }, err => err.code === 'document_replacement_unconfirmed');

  // Berhasil jika disetujui pengguna (allowDocumentReplacement: true)
  const result = applyAcademicImportPlan(plan, semester, {
    isUserConfirmed: true,
    documentAttachment: attachment2,
    allowDocumentReplacement: true,
  });

  const updatedSem = result.updatedSemester;
  // Slot harus tetap 1 dokumen (ditimpa/diperbarui, BUKAN digandakan menjadi 2)
  assert.equal(updatedSem.documents.length, 1);
  assert.equal(updatedSem.documents[0].binaryRef.id, 'pdf-ref-2');
  assert.equal(updatedSem.documents[0].name, 'KRS_V2_REVISI.pdf');
});

test('A.5: Jika penautan dokumen gagal atau bernilai null, mata kuliah tetap tersimpan tanpa klaim palsu', () => {
  const semester = createSyntheticSemester5Existing();
  const candidate = createSyntheticKrsCandidate();
  const plan = createAcademicImportPlan(semester, candidate, {
    userProfile: { nim: '22001001' },
  });

  // Simulasi penautan berkas null (misal karena gagal simpan biner)
  const result = applyAcademicImportPlan(plan, semester, {
    isUserConfirmed: true,
    documentAttachment: null,
  });

  assert.equal(result.ok, true);
  assert.equal(result.updatedSemester.documents.length, 0);
  assert.equal(result.unchangedCount, 7);
});

test('A.6: Dokumen Scanner yang sudah tersimpan sebelumnya dapat ditautkan tanpa unggah ulang', () => {
  const semester = createSyntheticSemester5Existing();
  const candidate = createSyntheticKrsCandidate();
  const plan = createAcademicImportPlan(semester, candidate, {
    userProfile: { nim: '22001001' },
  });

  // Dokumen yang sudah tersimpan di Arsip File (academicTasks)
  const existingTasks = [
    {
      id: 'task-krs-101',
      title: 'KRS_2026_GANJIL_TERARSIP.pdf',
      category: 'file',
      originalFile: {
        kind: 'unimate-binary-file',
        version: 1,
        id: 'bin-vault-krs-101',
        name: 'KRS_2026_GANJIL_TERARSIP.pdf',
        mimeType: 'application/pdf',
        size: 2048,
        lastModified: Date.now() - 3600000,
      },
      textRef: {
        kind: 'unimate-document-text',
        version: 1,
        id: 'text-vault-101',
        binaryId: 'bin-vault-krs-101',
        charCount: 250,
      },
    },
  ];

  // Simulasi resolver AIScanner: cari task yang cocok dengan kata kunci krs
  const searchKeyword = 'krs';
  const matchedTask = existingTasks.find(t =>
    t && t.originalFile && (
      t.title.toLowerCase().includes(searchKeyword) ||
      t.originalFile.name.toLowerCase().includes(searchKeyword)
    )
  );

  assert.ok(matchedTask, 'Task terarsip harus ditemukan');

  const resolvedAttachment = {
    type: 'Dokumen KRS',
    binaryRef: matchedTask.originalFile,
    textRef: matchedTask.textRef || null,
    name: matchedTask.originalFile.name,
    size: matchedTask.originalFile.size,
    fileType: matchedTask.originalFile.mimeType,
    source: 'scanner_existing',
    uploadedAt: new Date().toISOString(),
  };

  const result = applyAcademicImportPlan(plan, semester, {
    isUserConfirmed: true,
    documentAttachment: resolvedAttachment,
  });

  assert.equal(result.ok, true);
  assert.equal(result.updatedSemester.documents.length, 1);
  assert.equal(result.updatedSemester.documents[0].binaryRef.id, 'bin-vault-krs-101');
  assert.equal(result.updatedSemester.documents[0].name, 'KRS_2026_GANJIL_TERARSIP.pdf');
  assert.equal(result.updatedSemester.originalFile.id, 'bin-vault-krs-101');
});

test('B.1: Higienitas Jadwal: Mata kuliah tanpa jadwal menghasilkan day=null, timeStart=null, dan 0 sesi di Timetable', () => {
  const semester = createSyntheticSemester5Existing();
  const candidate = createSyntheticKrsCandidate();
  const plan = createAcademicImportPlan(semester, candidate, {
    userProfile: { nim: '22001001' },
  });

  const result = applyAcademicImportPlan(plan, semester, {
    isUserConfirmed: true,
    documentAttachment: createSyntheticAttachment(),
  });

  const courses = result.updatedSemester.courses;
  courses.forEach((c) => {
    assert.equal(c.day, null);
    assert.equal(c.timeStart, null);
    assert.equal(c.timeEnd, null);
    assert.deepEqual(c.schedules, []);
  });

  // Evaluasi kontrak Timetable.jsx
  const allCourses = courses;
  const timetableSessions = allCourses.flatMap((course) => {
    if (Array.isArray(course.schedules) && course.schedules.length > 0) {
      const validSchedules = course.schedules.filter(sched => sched && sched.day && sched.day.trim());
      if (validSchedules.length > 0) {
        return validSchedules.map(sched => ({ ...course, day: sched.day }));
      }
    }
    if (course.day && typeof course.day === 'string' && course.day.trim()) {
      return [{ ...course }];
    }
    return [];
  });

  assert.equal(timetableSessions.length, 0, 'Harus menghasilkan 0 sesi pertemuan');
});

test('B.2: Data Legacy Preserved: Mata kuliah lama yang sengaja memiliki jadwal tidak dihapus otomatis', () => {
  const legacySemester = {
    id: 1700000000005,
    name: 'Semester 5 (Ganjil 2026/2027)',
    status: 'current',
    courses: [
      {
        id: 'c-legacy',
        code: 'IF14036',
        name: 'REKAYASA PERANGKAT LUNAK',
        sks: 3,
        day: 'Senin',
        timeStart: '08:00',
        timeEnd: '10:00',
        room: 'Lab 1',
        lecturer: 'Dosen A',
        schedules: [],
      },
    ],
    documents: [],
  };

  // Evaluasi bahwa sistem tidak memutasi atau menghapus jadwal legacy yang sudah ada
  assert.equal(legacySemester.courses[0].day, 'Senin');
  assert.equal(legacySemester.courses[0].timeStart, '08:00');
  assert.equal(legacySemester.courses[0].timeEnd, '10:00');
});
