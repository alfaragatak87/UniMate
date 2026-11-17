import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, TriangleAlert } from 'lucide-react';
import { courseVaultBinaryStore } from '../services/binaryFileStore';
import { DOCX_PREVIEW_NOTE, renderDocxPreview } from '../services/docxPreview';
import './officePanel.css';

const STATUS = Object.freeze({ LOADING: 'loading', READY: 'ready', ERROR: 'error' });

// Mengecilkan halaman yang lebih lebar dari area pratinjau agar muat (zoom didukung Electron/Chromium). Batas bawah
// menjaga teks tetap terbaca; di layar sangat sempit pratinjau bergulir ke samping di dalam wadahnya sendiri.
const MIN_ZOOM = 0.55;
function fitPagesToWidth(viewport, body) {
  const wrapper = body.querySelector('.docx-wrapper');
  if (!wrapper) return;
  wrapper.style.zoom = '';
  const pages = Array.from(wrapper.querySelectorAll(':scope > section'));
  const widest = pages.reduce((max, page) => Math.max(max, page.offsetWidth), 0);
  const available = viewport.clientWidth - 24;
  if (widest > 0 && available > 0 && widest > available) {
    wrapper.style.zoom = String(Math.max(MIN_ZOOM, available / widest));
  }
}

/*
 * Pratinjau hanya-baca untuk satu berkas .docx (asli atau versi). Dokumen dirender oleh docx-preview lalu dibersihkan
 * (lihat services/docxPreview.js). Bila gagal, pengguna diarahkan ke unduh atau buka di Word lewat children.
 */
export default function DocxPreview({ entry, children }) {
  const viewportRef = useRef(null);
  const bodyRef = useRef(null);
  const styleRef = useRef(null);
  const [status, setStatus] = useState(STATUS.LOADING);

  const refit = useCallback(() => {
    if (viewportRef.current && bodyRef.current) fitPagesToWidth(viewportRef.current, bodyRef.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const body = bodyRef.current;
    const styles = styleRef.current;
    setStatus(STATUS.LOADING);
    (async () => {
      try {
        const blob = await courseVaultBinaryStore.get(entry.ref);
        if (cancelled) return;
        await renderDocxPreview(blob, body, styles);
        if (!cancelled) setStatus(STATUS.READY);
      } catch {
        if (!cancelled) setStatus(STATUS.ERROR);
      }
    })();
    return () => {
      cancelled = true;
      if (body) body.textContent = '';
      if (styles) styles.textContent = '';
    };
  }, [entry.ref]);

  // Ukuran halaman baru terukur setelah wadah tampil (status siap), dan dihitung ulang saat jendela berubah.
  useEffect(() => {
    if (status !== STATUS.READY) return undefined;
    refit();
    window.addEventListener('resize', refit);
    return () => window.removeEventListener('resize', refit);
  }, [status, refit]);

  return (
    <div className="office-preview">
      <p className="office-note">{DOCX_PREVIEW_NOTE}</p>
      {status === STATUS.LOADING && (
        <p className="office-status" role="status">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Menyiapkan pratinjau...
        </p>
      )}
      {status === STATUS.ERROR && (
        <div className="office-status office-status--error" role="alert">
          <span><TriangleAlert size={14} aria-hidden="true" /> Pratinjau tidak dapat dibuat untuk berkas ini. Berkas tidak diubah. Unduh lalu buka di Word untuk melihatnya.</span>
          {children}
        </div>
      )}
      <div
        ref={viewportRef}
        className="office-preview-viewport"
        role="region"
        aria-label="Pratinjau dokumen, hanya baca"
        tabIndex={0}
        hidden={status !== STATUS.READY}
      >
        <div ref={styleRef} className="office-preview-styles" />
        <div ref={bodyRef} className="office-preview-body" />
      </div>
    </div>
  );
}
