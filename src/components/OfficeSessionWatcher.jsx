import { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { useOfficeFileActions, useOfficeSessions } from '../hooks/useOfficeFiles';
import { subscribeOfficeChanges } from '../services/officeClient';
import {
  SESSION_STATES,
  dismissOfficeSessionChange,
  markOfficeSessionChanged,
} from '../services/officeSessions';
import { describeOfficeError } from '../services/officeVersionActions';
import { getOfficeInfo } from '../services/fileVersions';
import './officePanel.css';

const toastIdFor = sessionId => `office-${sessionId}`;

function ChangeToast({ sessionId, onSave, onLater }) {
  const session = useOfficeSessions().find(candidate => candidate.sessionId === sessionId);
  if (!session) return null;
  const saving = session.state === SESSION_STATES.SAVING;
  const label = getOfficeInfo(session.fileName)?.label ?? 'Office';

  return (
    <div className="office-toast" role="alert">
      <div className="office-toast-text">
        <strong>Perubahan terdeteksi di {label}</strong>
        <span>{session.fileName}</span>
        <span className="office-toast-hint">Simpan sebagai versi baru supaya hasil editmu ada di UniMate. Berkas asli tidak berubah.</span>
      </div>
      <div className="office-toast-actions">
        <button type="button" className="btn btn-primary" disabled={saving} onClick={onSave}>
          {saving ? <><Loader2 size={14} className="animate-spin" aria-hidden="true" /> Menyimpan...</> : 'Simpan versi baru'}
        </button>
        <button type="button" className="btn btn-outline" disabled={saving} onClick={onLater}>Nanti</button>
      </div>
    </div>
  );
}

/*
 * Tanpa tampilan sendiri: mendengarkan pemberitahuan "berkas disimpan ulang di aplikasi Office" dari proses utama dan
 * menampilkan pemberitahuan di halaman mana pun. Dipasang sekali di App supaya tetap bekerja walau pengguna pindah halaman.
 * Di Web/PWA jembatannya tidak ada, jadi komponen ini tidak melakukan apa-apa.
 */
export default function OfficeSessionWatcher() {
  const { saveSession } = useOfficeFileActions();
  const saveRef = useRef(saveSession);

  useEffect(() => {
    saveRef.current = saveSession;
  }, [saveSession]);

  useEffect(() => {
    const save = async sessionId => {
      try {
        const entry = await saveRef.current(sessionId);
        toast.dismiss(toastIdFor(sessionId));
        toast.success(`Disimpan sebagai Versi ${entry.number}.`);
      } catch (error) {
        toast.error(describeOfficeError(error, 'Versi baru tidak dapat disimpan.'));
      }
    };

    return subscribeOfficeChanges(info => {
      const session = markOfficeSessionChanged(info.sessionId);
      if (!session) return;
      toast.custom(
        () => (
          <ChangeToast
            sessionId={session.sessionId}
            onSave={() => void save(session.sessionId)}
            onLater={() => {
              dismissOfficeSessionChange(session.sessionId);
              toast.dismiss(toastIdFor(session.sessionId));
            }}
          />
        ),
        { id: toastIdFor(session.sessionId), duration: Infinity },
      );
    });
  }, []);

  return null;
}
