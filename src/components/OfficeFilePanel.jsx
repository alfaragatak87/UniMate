import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Download, ExternalLink, Eye, EyeOff, FileText, Loader2, Trash2, TriangleAlert, Upload } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import DocxPreview from './DocxPreview';
import { canPreviewDocx } from '../services/docxPreview';
import { useOfficeFileActions, useOfficeSessions } from '../hooks/useOfficeFiles';
import { courseVaultBinaryStore } from '../services/binaryFileStore';
import { formatVersionSize, getItemOfficeInfo, listItemFiles } from '../services/fileVersions';
import { isOfficeBridgeAvailable } from '../services/officeClient';
import { SESSION_STATES, dismissOfficeSessionChange } from '../services/officeSessions';
import { describeOfficeError } from '../services/officeVersionActions';
import './officePanel.css';

const ACCEPT_BY_KIND = Object.freeze({
  word: '.doc,.docx',
  excel: '.xls,.xlsx',
  powerpoint: '.ppt,.pptx',
});

const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

async function downloadEntry(entry) {
  const blob = await courseVaultBinaryStore.get(entry.ref);
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = entry.ref.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function SessionStatus({ session, label, onSave, onDismiss, onClose }) {
  if (!session) return null;
  if (session.state === SESSION_STATES.SAVING) {
    return (
      <p className="office-status" role="status">
        <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Menyimpan versi baru...
      </p>
    );
  }
  if (session.state === SESSION_STATES.CHANGED) {
    return (
      <div className="office-status office-status--changed" role="status">
        <span><Check size={14} aria-hidden="true" /> Perubahan terdeteksi di {label}.</span>
        <span className="office-status-actions">
          <button type="button" className="btn btn-primary" onClick={onSave}>Simpan sebagai versi baru</button>
          <button type="button" className="btn btn-outline" onClick={onDismiss}>Abaikan</button>
        </span>
      </div>
    );
  }
  if (session.state === SESSION_STATES.ERROR) {
    return (
      <div className="office-status office-status--error" role="alert">
        <span><TriangleAlert size={14} aria-hidden="true" /> {describeOfficeError({ code: session.errorCode }, 'Versi baru tidak dapat disimpan.')}</span>
        <span className="office-status-actions">
          <button type="button" className="btn btn-outline" onClick={onSave}>Coba lagi</button>
          <button type="button" className="btn btn-outline" onClick={onClose}>Tutup sesi</button>
        </span>
      </div>
    );
  }
  return (
    <div className="office-status" role="status">
      <span>Sedang dibuka di {label}. Simpan di {label}, lalu UniMate menawarkan versi baru.</span>
      <button type="button" className="btn btn-outline" onClick={onClose}>Tutup sesi</button>
    </div>
  );
}

/*
 * Panel berkas Office di jendela "Lihat" Tasks & Files: daftar berkas (versi terbaru di atas, berkas asli di bawah),
 * buka di aplikasi Office (Electron), unduh, unggah hasil edit, dan hapus versi. Berkas asli tidak pernah diubah.
 * Di Web/PWA tombol "Buka di ..." tidak ada; alurnya unduh, edit di Office, lalu unggah hasilnya.
 */
export default function OfficeFilePanel({ item }) {
  const info = getItemOfficeInfo(item);
  const sessions = useOfficeSessions();
  const { openEntry, saveSession, uploadVersion, deleteVersion, closeSession } = useOfficeFileActions();
  const [busyEntryId, setBusyEntryId] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [previewEntryId, setPreviewEntryId] = useState(null);
  const fileInputRef = useRef(null);
  const desktop = isOfficeBridgeAvailable();

  if (info === null) return null;
  const entries = listItemFiles(item);
  // Versi terbaru di atas, berkas asli paling bawah.
  const ordered = [...entries.slice(1), entries[0]];
  const itemSessions = sessions.filter(session => session.itemId === item.id);

  const guard = async (entryId, action, fallback) => {
    setBusyEntryId(entryId);
    try {
      await action();
    } catch (error) {
      toast.error(describeOfficeError(error, fallback));
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleOpen = entry => guard(entry.id, async () => {
    await openEntry(item, entry);
    toast.success(`${entry.label} dibuka di ${info.label}.`);
  }, `Berkas tidak dapat dibuka di ${info.label}.`);

  const handleSave = sessionId => guard(sessionId, async () => {
    const entry = await saveSession(sessionId);
    toast.success(`Disimpan sebagai Versi ${entry.number}.`);
  }, 'Versi baru tidak dapat disimpan.');

  const handleDownload = entry => guard(entry.id, () => downloadEntry(entry), 'Berkas tidak dapat diunduh.');

  const handleUpload = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const entry = await uploadVersion(item, file, ordered[0].id);
      toast.success(`Hasil edit disimpan sebagai Versi ${entry.number}.`);
    } catch (error) {
      toast.error(describeOfficeError(error, 'Hasil edit tidak dapat disimpan.'));
    } finally {
      setUploading(false);
    }
  };

  const confirmDeleteVersion = async () => {
    const entry = pendingDelete;
    setPendingDelete(null);
    if (!entry) return;
    if (previewEntryId === entry.id) setPreviewEntryId(null);
    const clean = await deleteVersion(item, entry);
    toast.success(clean ? `${entry.label} dihapus.` : `${entry.label} dihapus, tetapi sisa berkas di penyimpanan gagal dibersihkan.`);
  };

  return (
    <section className="office-panel" aria-label={`Berkas ${info.label}`}>
      <div className="office-head">
        <FileText size={20} aria-hidden="true" />
        <div>
          <strong>Berkas {info.label}</strong>
          <p className="office-note">
            Berkas asli tidak pernah diubah. Hasil edit disimpan sebagai versi baru.
            {!desktop && ` Di versi Web/PWA: unduh berkas, edit di ${info.label}, lalu unggah hasilnya di bawah.`}
          </p>
        </div>
      </div>

      <ul className="office-files">
        {ordered.map((entry, index) => {
          const session = itemSessions.find(candidate => candidate.entryId === entry.id) ?? null;
          const busy = busyEntryId === entry.id || (session !== null && busyEntryId === session.sessionId);
          const previewable = canPreviewDocx(entry.ref.name);
          const previewing = previewable && previewEntryId === entry.id;
          const meta = [
            entry.createdAt ? formatDate(entry.createdAt) : null,
            formatVersionSize(entry.ref.size),
            entry.source === 'upload' ? 'diunggah' : entry.source === 'office' ? `dari ${info.label}` : null,
          ].filter(Boolean).join(' · ');

          return (
            <li key={entry.id} className="office-file">
              <div className="office-file-main">
                <div className="office-file-text">
                  <span className="office-file-name">
                    {entry.kind === 'original' ? 'Berkas asli' : entry.label}
                    {index === 0 && entry.kind === 'version' && <span className="office-badge">Terbaru</span>}
                    {entry.kind === 'original' && <span className="office-badge office-badge--muted">Tidak diubah</span>}
                  </span>
                  <span className="office-file-meta">{meta}</span>
                </div>
                <div className="office-file-actions">
                  {previewable && (
                    <button
                      type="button"
                      className="btn btn-outline"
                      aria-expanded={previewing}
                      onClick={() => setPreviewEntryId(previewing ? null : entry.id)}
                    >
                      {previewing ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                      {previewing ? ' Tutup pratinjau' : ' Pratinjau'}
                    </button>
                  )}
                  {desktop && (
                    <button type="button" className={index === 0 ? 'btn btn-primary' : 'btn btn-outline'} disabled={busy} onClick={() => void handleOpen(entry)}>
                      {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <ExternalLink size={14} aria-hidden="true" />}
                      {' '}Buka di {info.label}
                    </button>
                  )}
                  <button type="button" className={desktop ? 'btn btn-outline' : 'btn btn-primary'} disabled={busy} onClick={() => void handleDownload(entry)}>
                    <Download size={14} aria-hidden="true" /> Unduh
                  </button>
                  {entry.kind === 'version' && (
                    <button type="button" className="btn btn-outline office-danger" aria-label={`Hapus ${entry.label}`} onClick={() => setPendingDelete(entry)}>
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              <SessionStatus
                session={session}
                label={info.label}
                onSave={() => void handleSave(session.sessionId)}
                onDismiss={() => dismissOfficeSessionChange(session.sessionId)}
                onClose={() => void closeSession(session.sessionId)}
              />
              {previewing && (
                <DocxPreview entry={entry}>
                  <button type="button" className="btn btn-outline" onClick={() => void handleDownload(entry)}>
                    <Download size={14} aria-hidden="true" /> Unduh
                  </button>
                </DocxPreview>
              )}
            </li>
          );
        })}
      </ul>

      <div className="office-upload">
        <button type="button" className="btn btn-outline" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
          {uploading ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Upload size={14} aria-hidden="true" />}
          {' '}Unggah hasil edit sebagai versi baru
        </button>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          accept={ACCEPT_BY_KIND[info.kind]}
          aria-label="Pilih berkas hasil edit"
          onChange={handleUpload}
        />
        <span className="office-note">Cocok bila kamu mengedit di perangkat lain atau di luar UniMate.</span>
      </div>

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={`Hapus ${pendingDelete?.label ?? 'versi'}?`}
        message="Versi ini akan dihapus dari perangkat dan tidak bisa dikembalikan. Berkas asli dan versi lain tidak terpengaruh."
        icon={Trash2}
        confirmText="Hapus"
        cancelText="Batal"
        onConfirm={() => void confirmDeleteVersion()}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}
