import { useEffect, useState } from 'react';
import { Bell, MonitorSmartphone } from 'lucide-react';
import toast from 'react-hot-toast';
import InfoTip from './InfoTip';
import { REMINDER_OFFSETS } from '../utils/deadlineReminders';
import {
  notificationPermission,
  readReminderSettings,
  requestNotificationPermission,
  showSystemNotification,
  writeReminderSettings,
} from '../services/reminderNotifier';

/*
 * Bagian "Pengingat" di Pengaturan: nyala/mati, H-3/H-1/Hari H, jam kirim, izin notifikasi, dan (khusus aplikasi
 * desktop) tetap berjalan di latar belakang serta ikut menyala saat Windows dinyalakan.
 */
const PERMISSION_TEXT = Object.freeze({
  granted: 'Notifikasi: diizinkan',
  denied: 'Notifikasi: diblokir, pengingat tampil di dalam aplikasi',
  default: 'Notifikasi: belum diizinkan',
  unsupported: 'Notifikasi: tidak didukung, pengingat tampil di dalam aplikasi',
});

function BackgroundSettings() {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  const [state, setState] = useState(null);

  useEffect(() => {
    let active = true;
    api?.getBackgroundSettings?.().then(value => { if (active) setState(value); }).catch(() => { if (active) setState(null); });
    return () => { active = false; };
  }, [api]);

  if (!api?.getBackgroundSettings) return null;

  const update = async (patch) => {
    try {
      setState(await api.setBackgroundSettings({ ...state, ...patch }));
    } catch {
      toast.error('Pengaturan latar belakang gagal disimpan.');
    }
  };

  return (
    <section className="settings-card" aria-labelledby="settings-bg-title">
      <div className="settings-title-row">
        <h3 className="settings-card-title" id="settings-bg-title">
          <MonitorSmartphone size={18} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: '0.5rem' }} />
          Aplikasi desktop
        </h3>
        <InfoTip label="Aplikasi desktop">
          Saat jendela ditutup, UniMate tetap berjalan sebagai ikon di area notifikasi Windows supaya pengingat tetap datang.
          Untuk keluar sepenuhnya, klik kanan ikon itu lalu pilih Keluar.
        </InfoTip>
      </div>
      <div className="settings-toggle">
        <p className="settings-card-desc" id="settings-bg-run">Tetap jalan saat jendela ditutup</p>
        <input type="checkbox" role="switch" className="settings-switch" aria-labelledby="settings-bg-run" disabled={!state}
          checked={Boolean(state?.runInBackground)} onChange={e => update({ runInBackground: e.target.checked })} />
      </div>
      <div className="settings-toggle">
        <p className="settings-card-desc" id="settings-bg-login">Jalan otomatis saat Windows menyala</p>
        <input type="checkbox" role="switch" className="settings-switch" aria-labelledby="settings-bg-login" disabled={!state}
          checked={Boolean(state?.openAtLogin)} onChange={e => update({ openAtLogin: e.target.checked })} />
      </div>
    </section>
  );
}

export default function ReminderSettings() {
  const [settings, setSettings] = useState(readReminderSettings);
  const [permission, setPermission] = useState(notificationPermission);

  const save = (next) => {
    setSettings(next);
    if (!writeReminderSettings(next)) toast.error('Pengaturan pengingat gagal disimpan.');
  };
  const toggleOffset = (offset, checked) => {
    const chosen = checked ? [...settings.offsets, offset] : settings.offsets.filter(o => o !== offset);
    save({ ...settings, offsets: Object.keys(REMINDER_OFFSETS).filter(o => chosen.includes(o)) });
  };
  const askPermission = async () => setPermission(await requestNotificationPermission());
  const sendTest = () => {
    const shown = showSystemNotification({ title: 'Contoh pengingat UniMate', body: 'Tenggat besok: Makalah Kewirausahaan', tag: 'unimate-test' });
    if (!shown) toast('Contoh pengingat UniMate: Tenggat besok, Makalah Kewirausahaan');
  };

  return (
    <>
      <section className="settings-card" aria-labelledby="settings-reminder-title">
        <div className="settings-toggle">
          <div className="settings-title-row">
            <h3 className="settings-card-title" id="settings-reminder-title">
              <Bell size={18} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: '0.5rem' }} />
              Pengingat tenggat
            </h3>
            <InfoTip label="Pengingat tenggat">
              Mengingatkan tugas dan agenda yang belum selesai, selama UniMate berjalan. Agar pengingat tetap datang di HP saat
              UniMate tertutup, pakai Ekspor ke kalender (.ics) di halaman Tasks &amp; Files.
            </InfoTip>
          </div>
          <input type="checkbox" role="switch" className="settings-switch" aria-labelledby="settings-reminder-title"
            checked={settings.enabled} onChange={e => save({ ...settings, enabled: e.target.checked })} />
        </div>

        <fieldset className="settings-fieldset" disabled={!settings.enabled}>
          <legend className="settings-card-desc">Ingatkan saya</legend>
          <div className="settings-checks">
            {Object.keys(REMINDER_OFFSETS).map(offset => (
              <label key={offset} className="settings-reminder-check">
                <input type="checkbox" checked={settings.offsets.includes(offset)} onChange={e => toggleOffset(offset, e.target.checked)} />
                {offset === 'Hari H' ? 'Hari H' : `${offset} (${REMINDER_OFFSETS[offset]} hari sebelum)`}
              </label>
            ))}
          </div>
          <label className="settings-reminder-check" htmlFor="settings-reminder-time">Jam kirim</label>
          <input id="settings-reminder-time" type="time" className="form-input settings-time" value={settings.time}
            onChange={e => e.target.value && save({ ...settings, time: e.target.value })} />
        </fieldset>

        <p className="settings-hint" role="status">{PERMISSION_TEXT[permission] ?? PERMISSION_TEXT.default}</p>
        <div className="settings-actions">
          {permission === 'default' && <button type="button" className="btn btn-primary" onClick={askPermission}>Izinkan notifikasi</button>}
          <button type="button" className="btn btn-outline" onClick={sendTest}>Coba notifikasi</button>
        </div>
      </section>
      <BackgroundSettings />
    </>
  );
}
