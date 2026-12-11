/**
 * Pengganti halaman AI Chat di Web/PWA.
 * AI butuh jembatan Electron, jadi di browser halaman obrolan tidak ditampilkan seolah bisa dipakai.
 * Input: tidak ada. Output: penjelasan singkat dan tautan ke fitur yang tetap jalan di web.
 */
import { Link } from 'react-router-dom';
import { Monitor, ScanLine } from 'lucide-react';

export default function ChatDesktopOnly() {
  return (
    <div className="chat-desktop-only">
      <div className="chat-avatar chat-avatar--lg" aria-hidden="true"><Monitor size={20} /></div>
      <h1>AI Chat ada di aplikasi desktop</h1>
      <p>
        Asisten AI memakai kunci API yang disimpan terenkripsi di aplikasi Windows UniMate,
        jadi tidak bisa dipakai dari browser.
      </p>
      <p>Di versi web, kamu tetap bisa memindai dokumen secara offline lewat AI Scanner.</p>
      <div className="chat-desktop-only-actions">
        <Link to="/ai-scanner" className="btn btn-primary"><ScanLine size={16} /> Buka AI Scanner</Link>
        <Link to="/" className="btn btn-outline">Kembali ke Dashboard</Link>
      </div>
    </div>
  );
}
