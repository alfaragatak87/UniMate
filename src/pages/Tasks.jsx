import { useState, useMemo, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';
import { Plus, Check, FileText, Trash2, Calendar, Clock, Paperclip, Eye, Download, Edit3, List, CheckSquare, Copy, ExternalLink, CalendarPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import MonthlyCalendar from '../components/MonthlyCalendar';
import { resolvePersistentDocument, hasPersistentDocumentText, resolvePersistentDocumentText } from '../services/persistentDocument';
import { courseVaultBinaryStore, BINARY_FILE_ACCEPT, BINARY_FILE_MAX_BYTES } from '../services/binaryFileStore';
import OfficeFilePanel from '../components/OfficeFilePanel';
import { useOfficeFileActions } from '../hooks/useOfficeFiles';
import { getItemOfficeInfo, getItemVersions, getLatestEntry, releaseItemVersions } from '../services/fileVersions';
import { isOfficeBridgeAvailable } from '../services/officeClient';
import { closeSessionsForItem } from '../services/officeSessions';
import { describeOfficeError } from '../services/officeVersionActions';
import { listActiveCourses } from '../utils/academicStats';
import { buildCalendar } from '../utils/icsExport';
import { readReminderSettings } from '../services/reminderNotifier';
import {
  TASK_COLUMNS,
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
} from '../utils/taskBoard';
import './tasks.css';

const TABS = [
  { id: 'all', label: 'Semua', icon: List },
  { id: 'task', label: 'Tugas', icon: CheckSquare },
  { id: 'event', label: 'Agenda', icon: Calendar },
  { id: 'file', label: 'Arsip', icon: Paperclip },
];

const TYPE_NOUN = { task: 'tugas', event: 'agenda', file: 'arsip' };

// Penjelasan satu kalimat per tab, supaya pengguna baru tahu beda Tugas, Agenda, dan Arsip.
const TAB_HINT = {
  all: 'Semua tugas, agenda, dan arsip dalam satu daftar, diurutkan dari tenggat terdekat.',
  task: 'Pekerjaan yang punya tenggat. Centang kotaknya bila selesai, atau ubah statusnya (Belum, Dikerjakan, Selesai).',
  event: 'Ujian, presentasi, atau acara pada tanggal tertentu. Tampil di kalender bulan ini.',
  file: 'Simpan materi, tautan, atau berkas kuliah (PDF, Word, gambar) supaya mudah dicari lagi.',
};
const TYPE_ICON = { task: CheckSquare, event: Calendar, file: FileText };
const EMPTY_COPY = {
  all: { title: 'Belum ada item', text: 'Tambah tugas, agenda, atau arsip pertamamu.' },
  file: { title: 'Belum ada arsip', text: 'Simpan materi atau tautan kuliah di sini.' },
  event: { title: 'Belum ada agenda', text: 'Catat ujian, libur, atau acara kampus.' },
};
const RING_RADIUS = 20;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const DELETE_COLOR = '#dc2626'; // putih di atasnya 4.83:1

function formatSafeDate(dateString, isShort = false) {
  if (!dateString) return '';
  const date = parseLocalDate(dateString) ?? new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString; // Teks bebas (mis. hasil scan) ditampilkan apa adanya.
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: isShort ? 'short' : 'long', year: 'numeric' });
}

function ProgressRing({ progress }) {
  return (
    <svg className="tasks-ring" viewBox="0 0 48 48" aria-hidden="true">
      <circle className="tasks-ring-track" cx="24" cy="24" r={RING_RADIUS} strokeWidth="5" />
      <circle
        className="tasks-ring-bar"
        cx="24"
        cy="24"
        r={RING_RADIUS}
        strokeWidth="5"
        strokeDasharray={RING_LENGTH}
        strokeDashoffset={RING_LENGTH * (1 - progress)}
      />
    </svg>
  );
}

function Stat({ label, value, tone }) {
  const classes = ['tasks-stat'];
  if (tone && value > 0) classes.push(`tasks-stat--${tone}`);
  if (value === 0) classes.push('tasks-stat--zero');
  return (
    <div className={classes.join(' ')}>
      <span className="tasks-stat-value">{value}</span>
      <span className="tasks-eyebrow">{label}</span>
    </div>
  );
}

function EmptyState({ title, text }) {
  return (
    <div className="tasks-empty">
      <svg className="tasks-empty-art" viewBox="0 0 88 88" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="18" y="10" width="52" height="68" rx="6" />
        <path className="tasks-art-accent" d="M30 10v68" />
        <path d="M38 28h22M38 40h22M38 52h12" opacity="0.6" />
        <path className="tasks-art-accent" d="M52 61l5 5 9-11" />
      </svg>
      <p className="tasks-empty-title">{title}</p>
      <p className="tasks-empty-text">{text}</p>
    </div>
  );
}

function ItemRow({ item, now, showStatus = false, draggable = false, onDragStart, onDragEnd, onToggleDone, onStatusChange, onEdit, onDelete, onPreview, onDownload, onOpenOffice }) {
  const isTask = item.type === 'task';
  const officeInfo = item.originalFile ? getItemOfficeInfo(item) : null;
  const versionCount = officeInfo ? getItemVersions(item).length : 0;
  const column = resolveTaskColumn(item);
  const isDone = isTask ? column === 'done' : item.done === true;
  const due = item.type === 'file' ? { state: 'none', label: '' } : describeDue(item.deadline, now);
  const dueState = isDone ? 'none' : due.state;
  const title = item.title || 'Tanpa judul';
  const TypeIcon = TYPE_ICON[item.type] || List;
  const dateText = item.type === 'file' ? '' : formatSafeDate(item.deadline, true); // Bulan disingkat agar baris tetap satu baris di HP.
  const dueText = [isDone ? '' : due.label, dateText].filter(Boolean).join(' · ') || (item.type === 'event' ? 'Tanpa tanggal' : '');
  const tags = [
    item.exam_type,
    item.task_type,
    item.project_type ? `${item.project_type}${item.task_number ? ` ke-${item.task_number}` : ''}` : null,
    item.meeting_number ? `Pertemuan ${item.meeting_number}` : null,
    item.semester ? `Semester ${item.semester}` : null,
  ].filter(Boolean);

  const classes = ['tasks-row', `tasks-row--${dueState}`];
  if (isDone) classes.push('is-done');

  return (
    <li
      className={classes.join(' ')}
      draggable={draggable ? 'true' : undefined}
      onDragStart={draggable ? (e) => onDragStart(e, item.id) : undefined}
      onDragEnd={draggable ? onDragEnd : undefined}
    >
      {isTask ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={isDone}
          aria-label={`Tandai selesai: ${title}`}
          className="tasks-check"
          onClick={() => onToggleDone(item.id)}
        >
          <span className="tasks-check-box">{isDone && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>
        </button>
      ) : (
        <span className="tasks-type-icon" aria-hidden="true"><TypeIcon size={20} /></span>
      )}

      <div className="tasks-row-main">
        <p className="tasks-row-title">
          {item.originalFile ? (
            <button type="button" className="tasks-title-btn" onClick={() => onPreview(item)}>{title}</button>
          ) : title}
        </p>
        {(item.course || tags.length > 0 || dueText || officeInfo) && (
          <p className="tasks-row-meta">
            {dueText && (
              <span className={`tasks-due tasks-due--${dueState}`}>
                <Clock size={14} aria-hidden="true" /> {dueText}
              </span>
            )}
            {officeInfo && (
              <span className="tasks-tag tasks-tag--office">
                {officeInfo.label}{versionCount > 0 ? ` · ${versionCount} versi` : ''}
              </span>
            )}
            {item.course && <span className="tasks-tag">{item.course}</span>}
            {tags.map(tag => <span key={tag} className="tasks-tag tasks-tag--plain">{tag}</span>)}
          </p>
        )}
      </div>

      <div className="tasks-row-actions">
        {showStatus && isTask && (
          <select
            className="tasks-status"
            aria-label={`Status: ${title}`}
            value={column}
            onChange={(e) => onStatusChange(item.id, e.target.value)}
          >
            {TASK_COLUMNS.map(option => <option key={option.id} value={option.id}>{option.title}</option>)}
          </select>
        )}
        {item.originalFile && (
          <>
            {officeInfo && (
              <button type="button" className="tasks-icon-btn" onClick={() => onOpenOffice(item)} aria-label={`Buka di ${officeInfo.label}: ${title}`} title={`Buka di ${officeInfo.label}`}>
                <ExternalLink size={18} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="tasks-icon-btn" onClick={() => onPreview(item)} aria-label={`Lihat dokumen: ${title}`} title="Lihat">
              <Eye size={18} aria-hidden="true" />
            </button>
            <button type="button" className="tasks-icon-btn" onClick={() => onDownload(item)} aria-label={`Unduh dokumen: ${title}`} title="Unduh">
              <Download size={18} aria-hidden="true" />
            </button>
          </>
        )}
        <button type="button" className="tasks-icon-btn" onClick={() => onEdit(item)} aria-label={`Edit: ${title}`} title="Edit">
          <Edit3 size={18} aria-hidden="true" />
        </button>
        <button type="button" className="tasks-icon-btn tasks-icon-btn--danger" onClick={() => onDelete(item)} aria-label={`Hapus: ${title}`} title="Hapus">
          <Trash2 size={18} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

export default function Tasks() {
  const location = useLocation();
  const navigate = useNavigate();
  const { tasks, setTasks, semesters } = useAppContext();

  const [activeTab, setActiveTab] = useState('all'); // 'all', 'task', 'event', 'file'
  const [showDone, setShowDone] = useState(false);
  const [mobileColumn, setMobileColumn] = useState('todo');
  const [now] = useState(() => new Date());

  useEffect(() => {
    if (location.state?.tab) {
      setActiveTab(location.state.tab);
    }
  }, [location.state]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({ title: '', deadline: '', type: 'task', course: '' });
  const [viewFile, setViewFile] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [attachFile, setAttachFile] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const officeActions = useOfficeFileActions();

  // Nama mata kuliah dari semester berstatus "current" (data bisa berupa string lama atau objek).
  const courseOptions = useMemo(() => {
    const names = [];
    for (const course of listActiveCourses(semesters)) {
      if (course.name && !names.includes(course.name)) names.push(course.name);
    }
    return names;
  }, [semesters]);

  const counts = useMemo(() => countItemsByType(tasks), [tasks]);
  const summary = useMemo(() => summarizeBoard(tasks, now), [tasks, now]);
  const columns = useMemo(() => groupTasksByColumn(tasks), [tasks]);
  const events = useMemo(() => tasks.filter(t => t.type === 'event'), [tasks]);

  const currentItems = useMemo(() => {
    const result = activeTab === 'all' ? tasks : tasks.filter(t => t.type === activeTab);
    return sortBoardItems(result);
  }, [tasks, activeTab]);

  const handleDelete = (id) => {
    setTasks(prev => prev.filter(t => t.id !== id));
    toast.success('Berhasil dihapus!');
  };

  // Menghapus item juga menutup sesi Office dan membersihkan biner versi hasil edit (berkas asli tidak disentuh).
  const confirmDelete = async () => {
    const item = pendingDelete;
    setPendingDelete(null);
    if (!item) return;
    await closeSessionsForItem(item.id);
    await releaseItemVersions(item, courseVaultBinaryStore);
    handleDelete(item.id);
  };

  // Tombol "Tambah tugas" di Dashboard membuka halaman ini dengan dialog tugas baru langsung terbuka.
  useEffect(() => {
    if (location.state?.add !== 'task') return;
    setActiveTab('task');
    setAttachFile(null);
    setFormData({ title: '', deadline: '', type: 'task', course: '' });
    setIsModalOpen(true);
    // Hapus penanda dari riwayat supaya muat ulang atau tombol Kembali tidak membuka dialog lagi.
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const handleOpenModal = (item = null) => {
    setAttachFile(null);
    if (item && item.id) {
      // Item lama bertipe di luar tiga tipe sah (mis. 'all') ikut dibetulkan saat pengguna menyimpan.
      setFormData({ ...item, type: normalizeItemType(item.type) });
    } else {
      setFormData({ title: '', deadline: '', type: normalizeItemType(activeTab), course: '' });
    }
    setIsModalOpen(true);
  };

  const handleAttachChange = (e) => {
    const file = e.target.files?.[0] ?? null;
    if (file && file.size > BINARY_FILE_MAX_BYTES) {
      toast.error('Berkas terlalu besar (maksimal 25 MB).');
      e.target.value = '';
      setAttachFile(null);
      return;
    }
    setAttachFile(file);
    if (file && !formData.title) setFormData(current => ({ ...current, title: file.name.replace(/\.[^.]+$/u, '') }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      // Berkas hanya dilampirkan pada item bertipe arsip yang belum punya berkas.
      let attached = null;
      if (attachFile && normalizeItemType(formData.type) === 'file' && !formData.originalFile) {
        try {
          const ref = await courseVaultBinaryStore.put(attachFile);
          attached = { originalFile: ref, fileType: ref.mimeType === 'application/pdf' ? 'pdf' : ref.mimeType.startsWith('image/') ? 'image' : 'other' };
        } catch (error) {
          toast.error(describeOfficeError(error, 'Berkas tidak dapat disimpan.'));
          return;
        }
      }
      if (formData.id) {
        setTasks(prev => prev.map(t => t.id === formData.id ? { ...t, ...formData, ...attached } : t));
        toast.success('Berhasil diperbarui!');
      } else {
        setTasks(prev => [{ ...formData, ...attached, id: Date.now(), status: 'todo', done: false }, ...prev]);
        toast.success('Berhasil ditambahkan!');
      }
      setIsModalOpen(false);
      setAttachFile(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = (id, status) => {
    setTasks(prev => prev.map(t => (t.id === id ? applyTaskStatus(t, status) : t)));
  };

  const handleToggleDone = (id) => {
    setTasks(prev => prev.map(t => (t.id === id ? toggleTaskDone(t) : t)));
  };

  const closeFilePreview = () => {
    viewFile?.release?.();
    setViewFile(null);
  };

  useEffect(() => () => viewFile?.release?.(), [viewFile]);

  const [previewTab, setPreviewTab] = useState('file');

  const openFilePreview = async (item) => {
    if (!item.originalFile) return;
    // Berkas Word/Excel/PowerPoint: tampilkan panel versi dan buka-di-Office, bukan pratinjau visual.
    if (getItemOfficeInfo(item) !== null) {
      closeFilePreview();
      setViewFile({ title: item.title, officeItemId: item.id, type: 'office', release: () => {}, ocrRecord: null });
      return;
    }
    try {
      const resolved = await resolvePersistentDocument(item.originalFile);
      let ocrRecord = null;
      if (hasPersistentDocumentText(item)) {
        try {
          ocrRecord = await resolvePersistentDocumentText(item, { store: courseVaultBinaryStore });
        } catch {
          ocrRecord = null;
        }
      }
      closeFilePreview();
      setPreviewTab('file');
      setViewFile({
        title: item.title,
        url: resolved.url,
        type: item.fileType,
        release: resolved.release,
        ocrRecord,
      });
    } catch {
      toast.error('Dokumen tidak tersedia atau referensinya rusak.');
    }
  };

  const handleCopyOcr = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Teks OCR berhasil disalin ke clipboard.');
    } catch {
      toast.error('Gagal menyalin teks OCR.');
    }
  };

  const handleDownloadOcr = (title, text) => {
    if (!text) return;
    try {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const baseName = (title || 'dokumen').replace(/\.[^.]+$/, '');
      a.href = url;
      a.download = `${baseName}-ocr.txt`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Teks OCR berhasil diunduh sebagai .txt');
    } catch {
      toast.error('Gagal mengunduh teks OCR.');
    }
  };

  const handleDownload = async (item) => {
    if (!item.originalFile) return;
    let resolved;
    try {
      resolved = await resolvePersistentDocument(item.originalFile);
      const a = document.createElement('a');
      a.href = resolved.url;
      const ext = item.fileType === 'pdf' ? '.pdf' : item.fileType === 'image' ? '.png' : '';
      a.download = resolved.name || (item.title || 'dokumen') + ext;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      toast.error('Dokumen tidak dapat diunduh. Metadata tetap dipertahankan.');
    } finally {
      resolved?.release();
    }
  };

  // Drag and Drop Handlers (desktop). Di layar sentuh, status diubah lewat kotak centang dan pemilih status.
  const handleDragStart = (e, taskId) => {
    e.dataTransfer.setData('taskId', taskId);
    e.currentTarget.classList.add('dragging');
  };

  const handleDragEnd = (e) => {
    e.currentTarget.classList.remove('dragging');
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (e, status) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('taskId');
    if (!taskId) return;

    setTasks(prev => prev.map(t => {
      if (t.id.toString() === taskId) {
        return applyTaskStatus(t, status);
      }
      return t;
    }));
  };

  const handleTabKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const index = TABS.findIndex(tab => tab.id === activeTab);
    const next = TABS[(index + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    setActiveTab(next.id);
    document.getElementById(`tasks-tab-${next.id}`)?.focus();
  };

  // Pintasan di baris: lanjutkan versi terbaru di aplikasi Office (desktop); di Web/PWA buka panel unduh/unggah.
  const handleOpenOffice = async (item) => {
    const entry = getLatestEntry(item);
    const info = getItemOfficeInfo(item);
    if (!entry || !info) return;
    if (!isOfficeBridgeAvailable()) {
      await openFilePreview(item);
      return;
    }
    try {
      await officeActions.openEntry(item, entry);
      toast.success(`${entry.label} dibuka di ${info.label}. Simpan di sana, lalu UniMate menawarkan versi baru.`);
    } catch (error) {
      toast.error(describeOfficeError(error, `Berkas tidak dapat dibuka di ${info.label}.`));
    }
  };

  const rowHandlers = {
    now,
    onToggleDone: handleToggleDone,
    onStatusChange: handleStatusChange,
    onEdit: handleOpenModal,
    onDelete: setPendingDelete,
    onPreview: (item) => void openFilePreview(item),
    onDownload: handleDownload,
    onOpenOffice: (item) => void handleOpenOffice(item),
  };
  const officeItem = viewFile?.officeItemId !== undefined ? tasks.find(t => t.id === viewFile.officeItemId) ?? null : null;
  const pendingVersionCount = pendingDelete ? getItemVersions(pendingDelete).length : 0;

  const formNoun = TYPE_NOUN[normalizeItemType(formData.type)];
  const formCourse = typeof formData.course === 'string' ? formData.course : '';
  const selectableCourses = formCourse && !courseOptions.includes(formCourse) ? [formCourse, ...courseOptions] : courseOptions;
  const ocrRecord = viewFile?.ocrRecord ?? null;
  const ocrEdited = ocrRecord ? ocrRecord.editedText !== null : false;

  // Ekspor tenggat aktif dan jadwal kuliah ke .ics, supaya pengingat datang dari kalender HP/Google meski UniMate tertutup.
  const handleExportCalendar = () => {
    try {
      const courses = listActiveCourses(semesters).map(item => item.course).filter(course => course && typeof course === 'object');
      const { text, taskCount, classCount } = buildCalendar({ tasks, courses, settings: readReminderSettings(), now: new Date() });
      if (taskCount + classCount === 0) {
        toast('Belum ada tenggat aktif atau jadwal kuliah untuk diekspor.');
        return;
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `unimate-kalender-${new Date().toISOString().slice(0, 10)}.ics`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`${taskCount} tenggat dan ${classCount} jadwal kuliah diekspor. Buka berkasnya di Google Calendar atau kalender HP.`);
    } catch {
      toast.error('Gagal membuat berkas kalender.');
    }
  };

  const addLabel = activeTab === 'all' ? 'Tambah' : `Tambah ${TYPE_NOUN[activeTab]}`;

  return (
    <div className="tasks">
      <header className="tasks-header">
        <div>
          <h1 className="tasks-title">Tasks & Files</h1>
          <p className="tasks-meta">Catat tugas, agenda ujian, dan simpan materi kuliah di satu tempat.</p>
        </div>
        <div className="tasks-header-actions">
          <button type="button" className="tasks-btn tasks-btn--ghost" onClick={handleExportCalendar}>
            <CalendarPlus size={18} aria-hidden="true" /> Ekspor ke kalender (.ics)
          </button>
          <button type="button" className="tasks-btn tasks-add--header" onClick={() => handleOpenModal()}>
            <Plus size={18} aria-hidden="true" /> {addLabel}
          </button>
        </div>
      </header>

      <section className="tasks-summary" aria-label="Ringkasan tugas">
        <div className="tasks-stat">
          <ProgressRing progress={summary.progress} />
          <div className="tasks-stat-text">
            <span className="tasks-stat-value">
              {summary.done}<span className="tasks-stat-of">/{summary.total}</span>
            </span>
            <span className="tasks-eyebrow">Selesai</span>
          </div>
        </div>
        <Stat label="Aktif" value={summary.active} />
        <Stat label="Terlambat" value={summary.overdue} tone="danger" />
        <Stat label="Hari ini" value={summary.today} tone="warning" />
      </section>

      <div className="tasks-tabs" role="tablist" aria-label="Kategori" onKeyDown={handleTabKeyDown}>
        {TABS.map(tab => {
          const TabIcon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tasks-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls="tasks-panel"
              tabIndex={selected ? 0 : -1}
              className="tasks-tab"
              onClick={() => setActiveTab(tab.id)}
            >
              <TabIcon size={16} aria-hidden="true" />
              <span>{tab.label}</span>
              <span className="tasks-tab-count">{counts[tab.id]}</span>
            </button>
          );
        })}
      </div>

      <p className="tasks-tab-hint">{TAB_HINT[activeTab]}</p>

      <div id="tasks-panel" role="tabpanel" aria-labelledby={`tasks-tab-${activeTab}`} key={activeTab}>
        {activeTab === 'task' ? (
          <>
            <div className="tasks-toolbar">
              <label className="tasks-toggle">
                <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />
                Tampilkan yang selesai
              </label>
            </div>

            <div className="tasks-segments" role="group" aria-label="Pilih status">
              {TASK_COLUMNS.map(col => (
                <button
                  key={col.id}
                  type="button"
                  className="tasks-segment"
                  aria-pressed={mobileColumn === col.id}
                  onClick={() => setMobileColumn(col.id)}
                >
                  {col.shortTitle} <span className="tasks-tab-count">{columns[col.id].length}</span>
                </button>
              ))}
            </div>

            <div className="tasks-board">
              {TASK_COLUMNS.map(col => {
                const colTasks = columns[col.id];
                const hideDone = col.id === 'done' && !showDone && colTasks.length > 0;
                return (
                  <section
                    key={col.id}
                    className={`tasks-col${mobileColumn === col.id ? ' is-selected' : ''}`}
                    aria-labelledby={`tasks-col-${col.id}`}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, col.id)}
                  >
                    <div className="tasks-col-head">
                      <h2 id={`tasks-col-${col.id}`} className="tasks-col-title tasks-eyebrow">{col.title}</h2>
                      <span className="tasks-count">{colTasks.length}</span>
                    </div>

                    {hideDone ? (
                      <button type="button" className="tasks-reveal" onClick={() => setShowDone(true)}>
                        Tampilkan {colTasks.length} tugas selesai
                      </button>
                    ) : colTasks.length === 0 ? (
                      <p className="tasks-col-empty">
                        Belum ada tugas.<span className="tasks-desktop-only"> Tarik tugas ke sini.</span>
                      </p>
                    ) : (
                      <ul className="tasks-list">
                        {colTasks.map(item => (
                          <ItemRow
                            key={item.id}
                            item={item}
                            showStatus
                            draggable
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                            {...rowHandlers}
                          />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        ) : activeTab === 'event' ? (
          <div className="tasks-agenda">
            <MonthlyCalendar events={events} onEventClick={handleOpenModal} />

            <section aria-labelledby="tasks-agenda-title">
              <h2 id="tasks-agenda-title" className="tasks-section-title tasks-eyebrow">Daftar agenda</h2>
              <div className="tasks-sheet">
                {currentItems.length === 0 ? (
                  <EmptyState {...EMPTY_COPY.event} />
                ) : (
                  <ul className="tasks-list">
                    {currentItems.map(item => <ItemRow key={item.id} item={item} {...rowHandlers} />)}
                  </ul>
                )}
              </div>
            </section>
          </div>
        ) : (
          <div className="tasks-sheet">
            {currentItems.length === 0 ? (
              <EmptyState {...EMPTY_COPY[activeTab]} />
            ) : (
              <ul className="tasks-list">
                {currentItems.map(item => <ItemRow key={item.id} item={item} {...rowHandlers} />)}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="tasks-add-bar">
        <button type="button" className="tasks-btn" onClick={() => handleOpenModal()}>
          <Plus size={20} aria-hidden="true" /> {addLabel}
        </button>
      </div>

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={`${formData.id ? 'Edit' : 'Tambah'} ${formNoun}`}>
        <form onSubmit={handleSave} className="tasks-form">
          <div className="form-group">
            <label htmlFor="tasks-form-type">Jenis Item</label>
            <select id="tasks-form-type" className="form-input" value={normalizeItemType(formData.type)} onChange={e => setFormData({ ...formData, type: e.target.value })}>
              <option value="task">Tugas Pribadi (To-Do)</option>
              <option value="event">Acara Kalender (Ujian/Libur)</option>
              <option value="file">File / Materi / Link</option>
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="tasks-form-title">Judul {formNoun}</label>
            <input id="tasks-form-title" type="text" required className="form-input" placeholder="Ketik judul di sini..." value={formData.title || ''} onChange={e => setFormData({ ...formData, title: e.target.value })} autoFocus />
          </div>

          <div className="form-group">
            <label htmlFor="tasks-form-course">Tautkan ke Mata Kuliah (Opsional)</label>
            <select id="tasks-form-course" className="form-input" value={formCourse} onChange={e => setFormData({ ...formData, course: e.target.value })}>
              <option value="">-- Tidak ditautkan --</option>
              {selectableCourses.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>

          {normalizeItemType(formData.type) === 'file' && !formData.originalFile && (
            <div className="form-group">
              <label htmlFor="tasks-form-file">Lampirkan Berkas (Opsional)</label>
              <input id="tasks-form-file" type="file" className="form-input" accept={BINARY_FILE_ACCEPT.join(',')} onChange={handleAttachChange} />
              <small className="tasks-form-hint">
                PDF, gambar, Word, Excel, PowerPoint, atau teks (maksimal 25 MB). Berkas Word, Excel, dan PowerPoint bisa dibuka di aplikasi Office dari sini.
              </small>
            </div>
          )}

          {(formData.type === 'task' || formData.type === 'event') && (
            <div className="form-group">
              <label htmlFor="tasks-form-deadline">{formData.type === 'event' ? 'Tanggal Acara' : 'Tenggat Waktu (Deadline)'}</label>
              <input id="tasks-form-deadline" type="date" className="form-input" value={formData.deadline || ''} onChange={e => setFormData({ ...formData, deadline: e.target.value })} />
            </div>
          )}

          <div className="form-actions">
            <button type="button" className="btn btn-outline" onClick={() => setIsModalOpen(false)}>Batal</button>
            <button type="submit" className="tasks-btn" disabled={isSaving}>{isSaving ? 'Menyimpan...' : `Simpan ${formNoun}`}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!viewFile} onClose={closeFilePreview} title={viewFile?.title || 'Dokumen'} width="720px">
        {officeItem && <OfficeFilePanel item={officeItem} />}
        {!officeItem && ocrRecord && (
          <div className="tasks-preview-tabs">
            <button type="button" className="tasks-btn tasks-btn--ghost tasks-btn--small tasks-preview-tab" aria-pressed={previewTab === 'file'} onClick={() => setPreviewTab('file')}>
              <Paperclip size={16} aria-hidden="true" /> Berkas Asli
            </button>
            <button type="button" className="tasks-btn tasks-btn--ghost tasks-btn--small tasks-preview-tab" aria-pressed={previewTab === 'ocr'} onClick={() => setPreviewTab('ocr')}>
              <FileText size={16} aria-hidden="true" /> Teks Hasil OCR
              <span className={`tasks-badge${ocrEdited ? ' tasks-badge--edited' : ''}`}>{ocrEdited ? 'Diedit' : 'Mesin'}</span>
            </button>
          </div>
        )}

        {officeItem ? null : previewTab === 'ocr' && ocrRecord ? (
          <div className="tasks-ocr">
            <div className="tasks-ocr-bar">
              <div className="tasks-ocr-info">
                <span className={`tasks-badge ${ocrEdited ? 'tasks-badge--edited' : 'tasks-badge--machine'}`}>
                  {ocrEdited ? 'Telah Diedit Pengguna' : 'Sesuai Hasil OCR Mesin'}
                </span>
                <span>{ocrRecord.text.length.toLocaleString('id-ID')} karakter</span>
                {ocrRecord.confidence !== null && ocrRecord.confidence !== undefined && (
                  <span>Keyakinan: ~{Math.round(ocrRecord.confidence)}%</span>
                )}
              </div>
              <div className="tasks-ocr-actions">
                <button type="button" className="tasks-btn tasks-btn--ghost tasks-btn--small" onClick={() => handleCopyOcr(ocrRecord.text)} title="Salin teks ke clipboard">
                  <Copy size={16} aria-hidden="true" /> Salin
                </button>
                <button type="button" className="tasks-btn tasks-btn--ghost tasks-btn--small" onClick={() => handleDownloadOcr(viewFile.title, ocrRecord.text)} title="Unduh teks sebagai .txt">
                  <Download size={16} aria-hidden="true" /> Unduh .txt
                </button>
              </div>
            </div>

            <textarea readOnly value={ocrRecord.text} className="tasks-ocr-text" aria-label="Teks hasil OCR" />

            {ocrEdited && (
              <small className="tasks-ocr-note">
                Teks asli mesin (rawText: {ocrRecord.rawText.length} karakter) tetap tersimpan utuh di IndexedDB secara permanen.
              </small>
            )}
          </div>
        ) : (
          <div className="tasks-preview-frame">
            {viewFile?.type === 'pdf' ? (
              <iframe src={viewFile.url} title="PDF Viewer" />
            ) : viewFile?.type === 'image' ? (
              <img src={viewFile.url} alt="Pratinjau Dokumen" />
            ) : (
              <div className="tasks-preview-none">
                <FileText size={48} aria-hidden="true" />
                <p>Pratinjau visual tidak tersedia untuk format file ini.</p>
              </div>
            )}
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="tasks-btn" onClick={closeFilePreview}>Tutup</button>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!pendingDelete}
        title="Hapus item ini?"
        message={`"${pendingDelete?.title || 'Tanpa judul'}" akan dihapus dari daftar${pendingVersionCount > 0 ? `, beserta ${pendingVersionCount} versi hasil edit` : ''}. Tindakan ini tidak dapat dibatalkan.`}
        icon={Trash2}
        confirmText="Hapus"
        cancelText="Batal"
        confirmColor={DELETE_COLOR}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
