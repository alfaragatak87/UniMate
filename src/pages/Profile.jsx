import { useState, useRef, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { User, Calendar, Save, Camera, Eye, Trash2, Upload, Download, ZoomIn, ZoomOut, RotateCcw, Building2, Sparkles, Undo2 } from 'lucide-react';
import toast from 'react-hot-toast';
import ConfirmDialog from '../components/ConfirmDialog';
import './profile.css';

const PROFILE_TOTAL_FIELDS = 8;
const FLASH_MS = 1500;

// Saran program studi untuk <datalist>; isian tetap bebas diketik.
const JURUSAN_SUGGESTIONS = Object.freeze([
  // Teknologi & Komputer
  "Teknik Informatika", "Sistem Informasi", "Ilmu Komputer", "Teknologi Informasi", "Rekayasa Perangkat Lunak", "Manajemen Informatika", "Sistem Komputer", "Kecerdasan Buatan", "Sains Data",
  // Teknik & Rekayasa
  "Teknik Sipil", "Teknik Mesin", "Teknik Elektro", "Teknik Industri", "Arsitektur", "Teknik Lingkungan", "Teknik Kimia", "Teknik Pertambangan", "Teknik Geologi", "Teknik Metalurgi", "Perencanaan Wilayah dan Kota (PWK)", "Teknik Penerbangan / Dirgantara", "Teknik Perkapalan", "Teknik Biomedis",
  // Kesehatan & Medis
  "Kedokteran", "Kedokteran Gigi", "Kedokteran Hewan", "Keperawatan", "Kebidanan", "Farmasi", "Kesehatan Masyarakat", "Gizi", "Fisioterapi", "Rekam Medis dan Informasi Kesehatan", "Radiologi",
  // Ekonomi & Bisnis
  "Manajemen", "Akuntansi", "Ekonomi Pembangunan", "Bisnis Digital", "Manajemen Bisnis", "Ilmu Ekonomi", "Keuangan", "Pemasaran", "Kewirausahaan",
  // Sosial & Politik
  "Ilmu Komunikasi", "Ilmu Hukum", "Hubungan Internasional", "Ilmu Administrasi Negara", "Ilmu Administrasi Bisnis", "Ilmu Pemerintahan", "Ilmu Politik", "Sosiologi", "Psikologi", "Kriminologi", "Ilmu Kesejahteraan Sosial", "Antropologi",
  // Sains & Matematika (MIPA)
  "Matematika", "Fisika", "Kimia", "Biologi", "Statistika", "Aktuaria", "Astronomi",
  // Pertanian & Kelautan
  "Agribisnis", "Agroteknologi", "Ilmu Tanah", "Ilmu Hama dan Penyakit Tumbuhan", "Penyuluhan Pertanian", "Kehutanan", "Peternakan", "Ilmu Kelautan", "Budi Daya Perairan", "Teknologi Hasil Pertanian",
  // Pendidikan
  "Pendidikan Guru Sekolah Dasar (PGSD)", "Pendidikan Anak Usia Dini (PAUD)", "Bimbingan dan Konseling", "Pendidikan Matematika", "Pendidikan Bahasa Inggris", "Pendidikan Bahasa Indonesia", "Pendidikan Agama Islam", "Pendidikan Jasmani dan Olahraga", "Pendidikan Biologi", "Pendidikan Fisika",
  // Sastra & Budaya
  "Sastra Inggris", "Sastra Indonesia", "Sastra Jepang", "Sastra Arab", "Sastra Mandarin", "Sastra Korea", "Sastra Jawa", "Ilmu Sejarah", "Arkeologi",
  // Seni & Desain
  "Desain Komunikasi Visual (DKV)", "Desain Interior", "Desain Produk", "Seni Rupa Murni", "Seni Tari", "Seni Musik", "Televisi dan Film", "Fotografi",
  // Pariwisata & Perhotelan
  "Pariwisata", "Perhotelan", "Manajemen Tata Boga",
]);

const PHASE_LABELS = Object.freeze({
  libur: 'Libur Semester',
  krs: 'Masa KRS dan Awal Kuliah',
  kuliah: 'Perkuliahan Aktif',
  uts: 'Ujian Tengah Semester (UTS)',
  uas: 'Ujian Akhir Semester (UAS)',
  khs: 'Akhir Semester dan Cek Nilai (KHS)',
});

const PHASE_NOTICE_NAMES = Object.freeze({
  uts: 'UTS',
  uas: 'UAS',
  krs: 'KRS & Awal Kuliah',
  khs: 'Akhir Semester (KHS)',
  libur: 'Libur Semester',
});

// Bidang yang belum diisi -> id input yang difokuskan saat chip diklik.
const MISSING_FIELD_IDS = Object.freeze({
  'Nama Singkat': 'input-nama-singkat',
  'Nama Lengkap': 'input-nama-lengkap',
  'NIM': 'input-nim',
  'Asal Kampus': 'input-asal-kampus',
  'Program Studi': 'input-jurusan',
  'Kalender Awal Kuliah': 'input-kalender-krs',
  'Kalender UTS': 'input-kalender-uts',
  'Kalender UAS': 'input-kalender-uas',
});

function phaseCalloutTone(phase) {
  if (phase === 'libur') return ' profile-callout--ok';
  if (phase === 'uts' || phase === 'uas') return ' profile-callout--warn';
  return '';
}

export default function Profile() {
  const {
    userName, setUserName,
    fullName, setFullName,
    nim, setNim,
    instansi, setInstansi,
    instansiNickname, setInstansiNickname,
    jurusan, setJurusan,
    jenjang, setJenjang,
    semesterProfile: semester, setSemesterProfile: setSemester,
    academicPhase, setAcademicPhase,
    isAutoPhase, setIsAutoPhase,
    nextSemesterDate, setNextSemesterDate,
    academicCalendar, setAcademicCalendar,
    profilePicture, setProfilePicture,
    semesters, setSemesters
  } = useAppContext();

  // Calculate Profile Completion
  const getProfileCompletionData = () => {
    let filledFields = 0;
    const totalFields = PROFILE_TOTAL_FIELDS;
    const missing = [];

    if (userName && userName !== 'Mahasiswa') filledFields++; else missing.push('Nama Singkat');
    if (fullName && fullName.trim() !== '') filledFields++; else missing.push('Nama Lengkap');
    if (nim && nim.trim() !== '') filledFields++; else missing.push('NIM');
    if (instansi && instansi.trim() !== '') filledFields++; else missing.push('Asal Kampus');
    if (jurusan && jurusan.trim() !== '') filledFields++; else missing.push('Program Studi');
    if (academicCalendar.krs && academicCalendar.krs !== '') filledFields++; else missing.push('Kalender Awal Kuliah');
    if (academicCalendar.uts && academicCalendar.uts !== '') filledFields++; else missing.push('Kalender UTS');
    if (academicCalendar.uas && academicCalendar.uas !== '') filledFields++; else missing.push('Kalender UAS');

    let status = 'yellow';
    if (filledFields === 0) status = 'red';
    if (filledFields === totalFields) status = 'green';

    return { status, missing, filledFields, totalFields };
  };

  const profileData = getProfileCompletionData();

  const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false);
  const [isViewingPhoto, setIsViewingPhoto] = useState(false);
  const [pendingPhaseChange, setPendingPhaseChange] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(1);

  const [nameInputValue, setNameInputValue] = useState(userName);
  const [fullNameInputValue, setFullNameInputValue] = useState(fullName);
  const [nimInputValue, setNimInputValue] = useState(nim);
  const [instansiInputValue, setInstansiInputValue] = useState(instansi);
  const [instansiNickInputValue, setInstansiNickInputValue] = useState(instansiNickname);
  const [jurusanInputValue, setJurusanInputValue] = useState(jurusan);
  const [jenjangInputValue, setJenjangInputValue] = useState(jenjang);
  const [semInputValue, setSemInputValue] = useState(semester);
  const [phaseInputValue, setPhaseInputValue] = useState(academicPhase);
  const [dateInputValue, setDateInputValue] = useState(nextSemesterDate);
  const [calendarInputValue, setCalendarInputValue] = useState(academicCalendar);

  const hasChanges =
    nameInputValue !== userName ||
    fullNameInputValue !== fullName ||
    nimInputValue !== nim ||
    instansiInputValue !== instansi ||
    instansiNickInputValue !== instansiNickname ||
    jurusanInputValue !== jurusan ||
    jenjangInputValue !== jenjang ||
    semInputValue != semester ||
    phaseInputValue !== academicPhase ||
    dateInputValue !== nextSemesterDate ||
    JSON.stringify(calendarInputValue) !== JSON.stringify(academicCalendar);

  const avatarMenuRef = useRef(null);
  const fileInputRef = useRef(null);
  const zoomContainerRef = useRef(null);

  // Auto-estimate academic phase
  useEffect(() => {
    if (!isAutoPhase) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let estimatedPhase = 'kuliah'; // Default to active class

    if (academicCalendar.krs || academicCalendar.uts || academicCalendar.uas || academicCalendar.libur) {
      // Use Exact Calendar Match
      const parseDate = (dStr) => dStr ? new Date(dStr).setHours(0,0,0,0) : null;
      const krsDate = parseDate(academicCalendar.krs);
      const utsDate = parseDate(academicCalendar.uts);
      const uasDate = parseDate(academicCalendar.uas);
      const liburDate = parseDate(academicCalendar.libur);
      const todayTime = today.getTime();

      if (liburDate && todayTime >= liburDate) {
        estimatedPhase = 'libur';
      } else if (uasDate && todayTime >= uasDate) {
        const diffUasDays = Math.floor((todayTime - uasDate) / (1000 * 60 * 60 * 24));
        if (diffUasDays < 14) {
          estimatedPhase = 'uas';
        } else {
          estimatedPhase = 'khs'; // Pasca UAS
        }
      } else if (utsDate && todayTime >= utsDate) {
        const diffUtsDays = Math.floor((todayTime - utsDate) / (1000 * 60 * 60 * 24));
        if (diffUtsDays < 14) {
          estimatedPhase = 'uts';
        } else {
          estimatedPhase = 'kuliah'; // Kembali kuliah setelah UTS
        }
      } else if (krsDate && todayTime >= krsDate) {
        // Between KRS and UTS
        // First 2 weeks is KRS phase
        const diffDays = Math.floor((todayTime - krsDate) / (1000 * 60 * 60 * 24));
        if (diffDays < 14) estimatedPhase = 'krs';
        else estimatedPhase = 'kuliah';
      } else if (krsDate && todayTime < krsDate) {
        estimatedPhase = 'libur';
      }
    } else if (nextSemesterDate) {
      // Fallback to old Week-Based Estimation
      const startDate = new Date(nextSemesterDate);
      startDate.setHours(0, 0, 0, 0);

      if (today < startDate) {
        estimatedPhase = 'libur';
      } else {
        const diffTime = today - startDate;
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const weekNumber = Math.floor(diffDays / 7) + 1;

        if (weekNumber <= 2) estimatedPhase = 'krs';
        else if (weekNumber > 2 && weekNumber <= 7) estimatedPhase = 'kuliah';
        else if (weekNumber === 8 || weekNumber === 9) estimatedPhase = 'uts';
        else if (weekNumber > 9 && weekNumber <= 15) estimatedPhase = 'kuliah';
        else if (weekNumber === 16 || weekNumber === 17) estimatedPhase = 'uas';
        else if (weekNumber > 17 && weekNumber <= 20) estimatedPhase = 'khs';
        else estimatedPhase = 'libur';
      }
    } else {
      return; // No data to auto-estimate
    }

    if (estimatedPhase !== academicPhase) {
      setPendingPhaseChange(estimatedPhase);
    }
  }, [nextSemesterDate, academicCalendar, isAutoPhase, academicPhase, setPendingPhaseChange]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(event.target)) {
        setIsAvatarMenuOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') setIsAvatarMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const syncInputsFromContext = () => {
    setNameInputValue(userName);
    setFullNameInputValue(fullName);
    setNimInputValue(nim);
    setInstansiInputValue(instansi);
    setInstansiNickInputValue(instansiNickname);
    setJurusanInputValue(jurusan);
    setJenjangInputValue(jenjang);
    setSemInputValue(semester);
    setPhaseInputValue(academicPhase);
    setDateInputValue(nextSemesterDate);
    setCalendarInputValue(academicCalendar);
  };

  useEffect(() => {
    syncInputsFromContext();
    // Sinkron hanya saat nilai tersimpan berubah; syncInputsFromContext dibuat ulang tiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userName, fullName, nim, instansi, instansiNickname, jurusan, jenjang, semester, academicPhase, nextSemesterDate, academicCalendar]);

  // Handle Mouse Wheel Zoom
  useEffect(() => {
    const container = zoomContainerRef.current;
    if (!container || !isViewingPhoto) return;

    const handleWheel = (e) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        setZoomLevel(prev => Math.min(prev + 0.15, 4));
      } else {
        setZoomLevel(prev => Math.max(prev - 0.15, 0.5));
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [isViewingPhoto]);

  const handleSaveProfile = () => {
    const newSemNum = parseInt(semInputValue) || 1;

    // Strict KHS Requirement check
    if (newSemNum > semester) {
      const currentSemesterObj = semesters.find(s => s.status === 'current');
      if (currentSemesterObj && !currentSemesterObj.originalFile) {
        toast.error(`Gagal Naik Semester: Anda belum mengunggah KHS/KRS untuk ${currentSemesterObj.name}! Silakan Scan KHS Anda terlebih dahulu.`);
        setSemInputValue(semester); // Revert input value
        return; // Abort save
      }
    }

    setUserName(nameInputValue);
    setFullName(fullNameInputValue);
    setNim(nimInputValue);
    setInstansi(instansiInputValue);
    setInstansiNickname(instansiNickInputValue);
    setJurusan(jurusanInputValue);
    setJenjang(jenjangInputValue);
    setSemester(newSemNum);

    let nextAutoPhase = isAutoPhase;
    if (dateInputValue !== nextSemesterDate) {
       nextAutoPhase = true;
       setNextSemesterDate(dateInputValue);
    }

    // Check if calendar changed
    const isCalendarChanged = JSON.stringify(calendarInputValue) !== JSON.stringify(academicCalendar);
    if (isCalendarChanged) {
       nextAutoPhase = true;
       setAcademicCalendar(calendarInputValue);
    }

    if (phaseInputValue !== academicPhase) {
       nextAutoPhase = false;
       setAcademicPhase(phaseInputValue);
    }

    setIsAutoPhase(nextAutoPhase);

    // Auto-sync semesters
    const targetSemName = `Semester ${newSemNum}`;
    let updatedSemesters = [...semesters];
    const existingIndex = updatedSemesters.findIndex(s => s.name.toLowerCase() === targetSemName.toLowerCase());

    if (existingIndex !== -1) {
      updatedSemesters = updatedSemesters.map((s, idx) => ({
        ...s,
        status: idx === existingIndex ? 'current' : 'past'
      }));
    } else {
      updatedSemesters = updatedSemesters.map(s => ({ ...s, status: 'past' }));
      updatedSemesters.push({
        id: Date.now().toString(),
        name: targetSemName,
        status: 'current',
        courses: []
      });
    }
    setSemesters(updatedSemesters);

    toast.success('Profil & Status Akademik berhasil disimpan!');
  };

  const handleDiscardChanges = () => {
    syncInputsFromContext();
    toast('Perubahan dibatalkan.');
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Gagal: Ukuran gambar maksimal 2MB!');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setProfilePicture(event.target.result);
      toast.success('Foto profil berhasil diperbarui!');
    };
    reader.readAsDataURL(file);
    setIsAvatarMenuOpen(false);
    if(fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDeletePhoto = () => {
    setProfilePicture('');
    setIsAvatarMenuOpen(false);
    toast.success('Foto profil berhasil dihapus!');
  };

  const handleDownloadPhoto = (aspectRatio, label) => {
    const img = new Image();
    img.src = profilePicture;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      let sw = img.width;
      let sh = img.height;
      let sx = 0;
      let sy = 0;

      if (aspectRatio) {
        const imgRatio = sw / sh;
        if (imgRatio > aspectRatio) {
          sw = sh * aspectRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = sw / aspectRatio;
          sy = (img.height - sh) / 2;
        }
      }

      canvas.width = sw;
      canvas.height = sh;

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const dataUrl = canvas.toDataURL('image/jpeg', 1.0);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `UniMate_PP_${label}.jpg`;
      a.click();
      toast.success(`Foto ukuran ${label} berhasil diunduh!`);
    };
  };

  const scrollToField = (label) => {
    const id = MISSING_FIELD_IDS[label];
    if (!id) return;
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
    el.classList.add('profile-flash');
    setTimeout(() => el.classList.remove('profile-flash'), FLASH_MS);
  };

  const semesterIsCustom = parseInt(semInputValue) > 8 || semInputValue === 'custom' || semInputValue === '';
  const ringClass = `profile-ring--${profileData.status}`;
  const progressPercent = Math.round((profileData.filledFields / profileData.totalFields) * 100);
  const matchedJurusan = JURUSAN_SUGGESTIONS.filter(j => j.toLowerCase().includes(jurusanInputValue.toLowerCase()));

  return (
    <div className="page-container profile-page">
      <div className="page-header" style={{ marginBottom: '1.5rem' }}>
        <h1 className="page-title">Profil Pengguna</h1>
        <p className="page-subtitle">Atur identitas dan status akademikmu. Data ini hanya tersimpan di perangkat ini.</p>
      </div>

      <div className="profile-grid">

        {/* Kolom Kiri: identitas dan kelengkapan */}
        <aside className="profile-aside" aria-label="Ringkasan profil">

          <section className={`profile-card profile-identity ${ringClass}`}>
            <div className="profile-photo-wrap" ref={avatarMenuRef}>
              <button
                type="button"
                className="profile-photo"
                aria-label={profilePicture ? 'Menu foto profil' : 'Unggah foto profil'}
                aria-haspopup={profilePicture ? 'menu' : undefined}
                aria-expanded={profilePicture ? isAvatarMenuOpen : undefined}
                onClick={() => profilePicture ? setIsAvatarMenuOpen(!isAvatarMenuOpen) : fileInputRef.current?.click()}
              >
                {profilePicture ? (
                  <img src={profilePicture} alt="" />
                ) : (
                  <span className="profile-photo-placeholder"><User size={56} aria-hidden="true" /></span>
                )}
                <span className="profile-photo-badge" aria-hidden="true"><Camera size={18} /></span>
              </button>
              <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} ref={fileInputRef} />

              {isAvatarMenuOpen && profilePicture && (
                <div className="profile-menu avatar-context-menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => { setIsViewingPhoto(true); setIsAvatarMenuOpen(false); }}><Eye size={16} aria-hidden="true" /> Lihat foto</button>
                  <button type="button" role="menuitem" onClick={() => { fileInputRef.current?.click(); setIsAvatarMenuOpen(false); }}><Upload size={16} aria-hidden="true" /> Ubah foto</button>
                  <button type="button" role="menuitem" className="profile-menu-danger" onClick={handleDeletePhoto}><Trash2 size={16} aria-hidden="true" /> Hapus foto</button>
                </div>
              )}
            </div>

            <h2 className="profile-display-name">{userName}</h2>
            <p className="profile-subtitle">{instansiNickname ? instansiNickname : `Semester ${semester}`}</p>
          </section>

          <section className={`profile-card ${ringClass}`} aria-labelledby="profile-progress-title">
            <div className="profile-progress-head">
              <h3 className="profile-progress-title" id="profile-progress-title">
                <Sparkles size={16} aria-hidden="true" /> Kelengkapan profil
              </h3>
              <span className="profile-progress-count">{profileData.filledFields}/{profileData.totalFields}</span>
            </div>
            <div
              className="profile-bar"
              role="progressbar"
              aria-labelledby="profile-progress-title"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercent}
            >
              <span style={{ width: `${progressPercent}%` }} />
            </div>

            {profileData.missing.length > 0 ? (
              <>
                <p className="profile-hint" style={{ marginTop: '0.75rem' }}>
                  Lengkapi data berikut agar cincin foto berubah hijau. Pilih satu untuk langsung ke isiannya:
                </p>
                <ul className="profile-missing">
                  {profileData.missing.map(item => (
                    <li key={item}>
                      <button type="button" onClick={() => scrollToField(item)}>{item}</button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="profile-done">Profil sudah lengkap.</p>
            )}
          </section>

        </aside>

        {/* Kolom Kanan: formulir */}
        <div className="profile-main">

          <section className="profile-card" aria-labelledby="profile-personal-title">
            <h3 className="profile-card-title" id="profile-personal-title">
              <User size={18} aria-hidden="true" /> Data pribadi
            </h3>
            <p className="profile-card-desc">Nama dan nomor induk yang tampil di Dashboard dan laporan.</p>

            <div className="profile-fields profile-fields--wide">
              <div className="profile-field">
                <label htmlFor="input-nama-lengkap">Nama lengkap</label>
                <input
                  id="input-nama-lengkap"
                  type="text"
                  className="form-input"
                  autoComplete="name"
                  value={fullNameInputValue}
                  onChange={(e) => setFullNameInputValue(e.target.value)}
                  placeholder="Cth: M. Alfa Rizky"
                />
              </div>
            </div>
            <div className="profile-fields" style={{ marginTop: '1rem' }}>
              <div className="profile-field">
                <label htmlFor="input-nama-singkat">Nama panggilan</label>
                <input
                  id="input-nama-singkat"
                  type="text"
                  className="form-input"
                  autoComplete="nickname"
                  value={nameInputValue}
                  onChange={(e) => setNameInputValue(e.target.value)}
                  placeholder="Nama..."
                />
              </div>
              <div className="profile-field">
                <label htmlFor="input-nim">NIM / NIS</label>
                <input
                  id="input-nim"
                  type="text"
                  className="form-input"
                  autoComplete="off"
                  value={nimInputValue}
                  onChange={(e) => setNimInputValue(e.target.value)}
                  placeholder="Nomor induk..."
                />
              </div>
            </div>
          </section>

          <section className="profile-card" aria-labelledby="profile-institution-title">
            <h3 className="profile-card-title" id="profile-institution-title">
              <Building2 size={18} aria-hidden="true" /> Data institusi
            </h3>
            <p className="profile-card-desc">Asal kampus, jenjang, program studi, dan semester yang sedang berjalan.</p>

            <div className="profile-fields profile-fields--wide">
              <div className="profile-field">
                <label htmlFor="input-asal-kampus">Nama instansi (lengkap)</label>
                <input
                  id="input-asal-kampus"
                  type="text"
                  className="form-input"
                  value={instansiInputValue}
                  onChange={(e) => setInstansiInputValue(e.target.value)}
                  placeholder="Cth: Institut Teknologi dan Bisnis..."
                />
              </div>
            </div>

            <div className="profile-fields" style={{ marginTop: '1rem' }}>
              <div className="profile-field">
                <label htmlFor="input-singkatan">Singkatan kampus</label>
                <input
                  id="input-singkatan"
                  type="text"
                  className="form-input"
                  value={instansiNickInputValue}
                  onChange={(e) => setInstansiNickInputValue(e.target.value)}
                  placeholder="Cth: WIGA"
                />
              </div>
              <div className="profile-field">
                <label htmlFor="input-semester">Semester</label>
                <div className="profile-field-row">
                  <select
                    id="input-semester"
                    className="form-input"
                    value={semesterIsCustom ? 'custom' : semInputValue}
                    onChange={(e) => {
                      if (e.target.value === 'custom') {
                        setSemInputValue('');
                      } else {
                        setSemInputValue(Number(e.target.value));
                      }
                    }}
                    style={semesterIsCustom ? { flex: '0 0 auto' } : undefined}
                  >
                    {[1,2,3,4,5,6,7,8].map(num => (
                      <option key={num} value={num}>{num}</option>
                    ))}
                    <option value="custom">Lainnya...</option>
                  </select>

                  {semesterIsCustom && (
                    <input
                      type="number"
                      className="form-input"
                      aria-label="Nomor semester"
                      min="1" max="20"
                      value={semInputValue === 'custom' ? '' : semInputValue}
                      onChange={(e) => setSemInputValue(e.target.value)}
                      placeholder="Ketik..."
                      style={{ minWidth: '80px' }}
                    />
                  )}
                </div>
              </div>
              <div className="profile-field">
                <label htmlFor="input-jenjang">Jenjang</label>
                <select
                  id="input-jenjang"
                  className="form-input"
                  value={jenjangInputValue}
                  onChange={(e) => setJenjangInputValue(e.target.value)}
                >
                  <option value="">Pilih...</option>
                  <option value="SMA">SMA</option>
                  <option value="SMK">SMK</option>
                  <option value="D1">D1</option>
                  <option value="D2">D2</option>
                  <option value="D3">D3</option>
                  <option value="D4">D4</option>
                  <option value="S1">S1</option>
                  <option value="S2">S2</option>
                  <option value="S3">S3</option>
                </select>
              </div>
              <div className="profile-field">
                <label htmlFor="input-jurusan">Jurusan / Prodi</label>
                <input
                  id="input-jurusan"
                  type="text"
                  className="form-input"
                  list="profile-jurusan-list"
                  value={jurusanInputValue}
                  onChange={(e) => setJurusanInputValue(e.target.value)}
                  placeholder="Cth: Sistem Informasi"
                />
                <datalist id="profile-jurusan-list">
                  {matchedJurusan.map(item => <option key={item} value={item} />)}
                </datalist>
              </div>
            </div>
          </section>

          <section className="profile-card" aria-labelledby="profile-calendar-title">
            <h3 className="profile-card-title" id="profile-calendar-title">
              <Calendar size={18} aria-hidden="true" /> Kalender dan fase akademik
            </h3>
            <p className="profile-card-desc">UniMate memakai tanggal di bawah untuk menebak fase kuliahmu dan menyesuaikan pengingat.</p>

            <div className="profile-field">
              <label htmlFor="input-fase">
                Fase akademik saat ini
                {isAutoPhase && <span className="profile-auto"><Sparkles size={12} aria-hidden="true" /> Otomatis aktif</span>}
              </label>
              <select
                id="input-fase"
                className="form-input"
                value={phaseInputValue}
                onChange={(e) => setPhaseInputValue(e.target.value)}
              >
                {Object.entries(PHASE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              {!isAutoPhase && phaseInputValue !== 'libur' && (
                <p className="profile-hint">Mode manual aktif. Atur kalender akademik dengan benar agar deteksi otomatis aktif kembali.</p>
              )}
            </div>

            <div className={`profile-callout${phaseCalloutTone(phaseInputValue)}`}>
              {phaseInputValue === 'libur' && <span><strong>Selamat liburan!</strong> Setel tanggal kalender akademik di bawah agar UniMate siap menyambut semester baru.</span>}
              {phaseInputValue === 'krs' && <span><strong>Awal semester baru.</strong> Segera scan <strong>KRS</strong> dan jadwal mingguanmu di menu Semesters supaya tidak ada jadwal yang terlewat.</span>}
              {phaseInputValue === 'kuliah' && <span><strong>Perkuliahan aktif.</strong> Fokus belajar dan jangan lupa kerjakan tugas dari dosen.</span>}
              {phaseInputValue === 'uts' && <span><strong>Masa UTS tiba.</strong> Sudah scan jadwal <strong>KRU UTS</strong>? Pastikan jadwal ujianmu benar.</span>}
              {phaseInputValue === 'uas' && <span><strong>Masa UAS di depan mata.</strong> Segera scan jadwal <strong>KRU UAS</strong>-mu. Semangat!</span>}
              {phaseInputValue === 'khs' && <span><strong>UAS usai.</strong> Apakah kamu libur (Ganjil/Genap)? Pastikan <strong>tanggal Libur / KHS</strong> di kalendermu sudah diatur.</span>}
            </div>

            <div className="profile-subsection">
              <h4>Jadwal penting</h4>
              <div className="profile-fields">
                <div className="profile-field">
                  <label htmlFor="input-kalender-krs">Mulai kuliah / KRS</label>
                  <input
                    id="input-kalender-krs"
                    type="date"
                    className="form-input"
                    value={calendarInputValue.krs || dateInputValue}
                    onChange={(e) => setCalendarInputValue({...calendarInputValue, krs: e.target.value})}
                  />
                </div>
                <div className="profile-field">
                  <label htmlFor="input-kalender-uts">Mulai UTS</label>
                  <input
                    id="input-kalender-uts"
                    type="date"
                    className="form-input"
                    value={calendarInputValue.uts}
                    onChange={(e) => setCalendarInputValue({...calendarInputValue, uts: e.target.value})}
                  />
                </div>
                <div className="profile-field">
                  <label htmlFor="input-kalender-uas">Mulai UAS</label>
                  <input
                    id="input-kalender-uas"
                    type="date"
                    className="form-input"
                    value={calendarInputValue.uas}
                    onChange={(e) => setCalendarInputValue({...calendarInputValue, uas: e.target.value})}
                  />
                </div>
                <div className="profile-field">
                  <label htmlFor="input-kalender-libur">Libur semester / KHS</label>
                  <input
                    id="input-kalender-libur"
                    type="date"
                    className="form-input"
                    value={calendarInputValue.libur}
                    onChange={(e) => setCalendarInputValue({...calendarInputValue, libur: e.target.value})}
                  />
                </div>
              </div>
            </div>
          </section>

          <div className={`profile-savebar${hasChanges ? ' is-dirty' : ''}`} role="region" aria-label="Simpan perubahan">
            <span className="profile-savebar-text" role="status">
              {hasChanges ? 'Ada perubahan yang belum disimpan.' : 'Semua perubahan sudah tersimpan.'}
            </span>
            <div className="profile-savebar-actions">
              <button type="button" className="btn btn-outline" onClick={handleDiscardChanges} disabled={!hasChanges}>
                <Undo2 size={16} aria-hidden="true" /> Batalkan
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSaveProfile}>
                <Save size={16} aria-hidden="true" /> Simpan perubahan
              </button>
            </div>
          </div>
        </div>

      </div>

      {pendingPhaseChange && (
        <ConfirmDialog
          isOpen={true}
          title="Perubahan Fase Akademik"
          message={`Berdasarkan kalender Anda, saat ini Anda memasuki masa ${
            PHASE_NOTICE_NAMES[pendingPhaseChange] ?? 'Perkuliahan Aktif'
          }. Ingin mengaktifkan mode ini?`}
          icon={Calendar}
          confirmText="Ya, Aktifkan"
          cancelText="Nanti Saja"
          onConfirm={() => {
            setAcademicPhase(pendingPhaseChange);
            setPhaseInputValue(pendingPhaseChange);
            setPendingPhaseChange(null);
          }}
          onCancel={() => {
            setPendingPhaseChange(null);
            setIsAutoPhase(false);
          }}
        />
      )}

      {isViewingPhoto && profilePicture && (
        <div className="photo-modal-overlay" role="dialog" aria-modal="true" aria-label="Foto profil" onMouseDown={e => e.stopPropagation()} onClick={() => { setIsViewingPhoto(false); setZoomLevel(1); }}>
          <div className="photo-modal-content" onClick={e => e.stopPropagation()}>
            <div className="photo-zoom-container" ref={zoomContainerRef}>
              <img src={profilePicture} alt="Foto profil ukuran penuh" style={{ height: `${zoomLevel * 60}vh`, width: 'auto' }} />
            </div>
            <div className="zoom-controls">
              <button onClick={(e) => { e.stopPropagation(); setZoomLevel(prev => Math.max(prev - 0.25, 0.5)); }} title="Perkecil" aria-label="Perkecil"><ZoomOut size={18}/></button>
              <button onClick={(e) => { e.stopPropagation(); setZoomLevel(1); }} title="Reset zoom" aria-label="Reset zoom"><RotateCcw size={16}/></button>
              <button onClick={(e) => { e.stopPropagation(); setZoomLevel(prev => Math.min(prev + 0.5, 4)); }} title="Perbesar" aria-label="Perbesar"><ZoomIn size={18}/></button>
            </div>

            <div className="photo-modal-download-menu">
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600', marginBottom: '0.5rem' }}>UNDUH FOTO (CROP)</span>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button onClick={() => handleDownloadPhoto(null, 'Asli')}><Download size={14} /> Ukuran Asli</button>
                <button onClick={() => handleDownloadPhoto(2/3, '4x6')}><Download size={14} /> 4x6</button>
                <button onClick={() => handleDownloadPhoto(3/4, '3x4')}><Download size={14} /> 3x4</button>
                <button onClick={() => handleDownloadPhoto(1, '1x1')}><Download size={14} /> 1x1 (Persegi)</button>
              </div>
            </div>
            <button className="photo-modal-close" onClick={() => { setIsViewingPhoto(false); setZoomLevel(1); }}>Tutup Foto</button>
          </div>
        </div>
      )}
    </div>
  );
}
