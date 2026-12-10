import { Download, Smartphone } from 'lucide-react';
import { runInstall, useInstallState } from '../hooks/useInstallState';
import InfoTip from './InfoTip';

/*
 * Kartu "Pasang aplikasi" di Pengaturan, Umum. Tampil sesuai kemampuan browser: tombol pasang (Chrome/Edge),
 * petunjuk manual (iPhone/iPad), keterangan sudah terpasang, atau petunjuk menu browser bila tidak ada event pasang.
 * Tidak ditampilkan di aplikasi desktop Electron.
 */
const TEXT = Object.freeze({
  available: 'Ikon di layar utama, buka layar penuh.',
  ios: 'Safari: Bagikan, lalu Tambah ke Layar Utama.',
  installed: 'Sudah terpasang di perangkat ini.',
  unsupported: 'Menu browser: Instal aplikasi / Tambahkan ke layar utama.',
});

export default function InstallAppCard() {
  const state = useInstallState();
  if (typeof window !== 'undefined' && window.electronAPI) return null;

  return (
    <section className="settings-card" aria-labelledby="settings-install-title">
      <div className="settings-card-head">
        <div>
          <div className="settings-title-row">
            <h3 className="settings-card-title" id="settings-install-title">
              <Smartphone size={18} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: '0.5rem' }} />
              Pasang aplikasi
            </h3>
            <InfoTip label="Pasang aplikasi">
              UniMate bisa dipasang seperti aplikasi biasa dan dibuka tanpa internet. Data tetap tersimpan di perangkat ini;
              data di HP dan laptop belum tersinkron otomatis.
            </InfoTip>
          </div>
          <p className="settings-card-desc">{TEXT[state] ?? TEXT.unsupported}</p>
        </div>
        {state === 'installed' && <span className="settings-badge settings-badge--ok">Terpasang</span>}
      </div>
      {state === 'available' && (
        <div className="settings-actions">
          <button type="button" className="btn btn-primary" onClick={runInstall}>
            <Download size={18} aria-hidden="true" /> Pasang aplikasi
          </button>
        </div>
      )}
    </section>
  );
}
