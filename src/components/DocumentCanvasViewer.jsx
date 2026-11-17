/**
 * src/components/DocumentCanvasViewer.jsx
 *
 * Komponen Pratinjau Dokumen Universal (PDF, Gambar, Teks/CSV)
 *
 * Fitur:
 * 1. Menggunakan HTML5 Canvas berbasis PDF.js untuk rendering PDF lokal (anti-blank screen).
 * 2. Pratinjau gambar responsif (JPG, PNG, WebP, BMP) dengan pan/zoom seragam.
 * 3. Pratinjau teks/CSV terstruktur.
 * 4. Navigasi multi-halaman (prev/next, counter halaman).
 * 5. Kontrol zoom (zoom in, zoom out, fit width, persentase).
 * 6. Rotasi dokumen (90°, 180°, 270°, 360°).
 * 7. Tombol download berkas fisik asli.
 * 8. Penanganan error elegan jika dokumen rusak.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Download,
  Maximize2,
  FileText,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { loadPdfDocument } from '../services/pdfRenderer';

export default function DocumentCanvasViewer({
  file,
  fileUrl,
  mimeType,
  fileName = 'Dokumen',
  initialPage = 1,
  onPageChange,
  style = {},
  className = '',
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pdfController, setPdfController] = useState(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [totalPages, setTotalPages] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [rotation, setRotation] = useState(0);
  const [textContent, setTextContent] = useState(null);
  const [imageSrc, setImageSrc] = useState(null);

  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const isMountedRef = useRef(true);

  // Deteksi tipe dokumen
  const effectiveMime = (mimeType || file?.type || '').toLowerCase();
  const isPdf = effectiveMime === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
  const isImage = effectiveMime.startsWith('image/') || /\.(jpe?g|png|webp|bmp|gif)$/i.test(fileName);
  const isText = effectiveMime.startsWith('text/') || /\.(txt|csv|json|md)$/i.test(fileName);

  // Muat sumber dokumen
  useEffect(() => {
    isMountedRef.current = true;
    setLoading(true);
    setError(null);
    setPdfController(null);
    setCurrentPage(1);
    setTotalPages(1);
    setZoomLevel(1.0);
    setRotation(0);
    setTextContent(null);
    setImageSrc(null);

    let activeController = null;
    let objectUrl = null;

    async function initializeDoc() {
      try {
        if (!file && !fileUrl) {
          setLoading(false);
          return;
        }

        const source = file || fileUrl;

        if (isPdf) {
          activeController = await loadPdfDocument(source);
          if (!isMountedRef.current) {
            activeController.destroy();
            return;
          }
          setPdfController(activeController);
          setTotalPages(activeController.numPages);
          setLoading(false);
        } else if (isImage) {
          if (file instanceof Blob) {
            objectUrl = URL.createObjectURL(file);
            setImageSrc(objectUrl);
          } else if (typeof source === 'string') {
            setImageSrc(source);
          }
          setTotalPages(1);
          setLoading(false);
        } else if (isText) {
          if (file instanceof Blob) {
            const text = await file.text();
            if (isMountedRef.current) setTextContent(text);
          } else if (typeof source === 'string' && source.startsWith('data:')) {
            const base64 = source.split(',')[1];
            if (isMountedRef.current) setTextContent(atob(base64));
          } else if (typeof source === 'string') {
            const res = await fetch(source);
            const text = await res.text();
            if (isMountedRef.current) setTextContent(text);
          }
          setTotalPages(1);
          setLoading(false);
        } else {
          setLoading(false);
        }
      } catch (err) {
        if (isMountedRef.current) {
          setError(err?.message || 'Gagal memuat pratinjau dokumen.');
          setLoading(false);
        }
      }
    }

    initializeDoc();

    return () => {
      isMountedRef.current = false;
      if (activeController) {
        activeController.destroy();
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [file, fileUrl, isPdf, isImage, isText, fileName]);

  // Render halaman PDF saat halaman, zoom, atau rotasi berubah
  const renderCurrentPdfPage = useCallback(async () => {
    if (!pdfController || !canvasRef.current || !isPdf) return;

    try {
      await pdfController.renderPage(currentPage, canvasRef.current, {
        scale: zoomLevel * 1.5,
        rotation,
      });
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException' && isMountedRef.current) {
        console.warn('Gagal merender halaman PDF:', err);
      }
    }
  }, [pdfController, currentPage, zoomLevel, rotation, isPdf]);

  useEffect(() => {
    renderCurrentPdfPage();
  }, [renderCurrentPdfPage]);

  // Navigasi halaman
  const handlePrevPage = () => {
    if (currentPage > 1) {
      const next = currentPage - 1;
      setCurrentPage(next);
      if (onPageChange) onPageChange(next, totalPages);
    }
  };

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      const next = currentPage + 1;
      setCurrentPage(next);
      if (onPageChange) onPageChange(next, totalPages);
    }
  };

  // Zoom
  const handleZoomIn = () => {
    setZoomLevel(prev => Math.min(prev + 0.25, 3.0));
  };

  const handleZoomOut = () => {
    setZoomLevel(prev => Math.max(prev - 0.25, 0.5));
  };

  const handleFitWidth = () => {
    setZoomLevel(1.0);
    setRotation(0);
  };

  const handleRotate = () => {
    setRotation(prev => (prev + 90) % 360);
  };

  // Download berkas asli
  const handleDownload = () => {
    try {
      if (file instanceof Blob) {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName || 'dokumen';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (fileUrl) {
        const a = document.createElement('a');
        a.href = fileUrl;
        a.download = fileName || 'dokumen';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (e) {
      console.error('Download error:', e);
    }
  };

  return (
    <div
      className={`document-canvas-viewer ${className}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: '420px',
        backgroundColor: 'var(--card-bg, #ffffff)',
        borderRadius: '12px',
        border: '1px solid var(--border-color, #e2e8f0)',
        overflow: 'hidden',
        position: 'relative',
        ...style,
      }}
    >
      {/* Top Bar: Judul & Halaman */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.65rem 1rem',
          borderBottom: '1px solid var(--border-color, #e2e8f0)',
          backgroundColor: 'var(--bg-color, #f8fafc)',
          fontSize: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>
          <FileText size={16} style={{ color: 'var(--primary-color, #3b82f6)' }} />
          <span style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={fileName}>
            {fileName}
          </span>
        </div>

        {/* Indikator & Kontrol Halaman (khusus PDF multi-halaman) */}
        {isPdf && totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <button
              type="button"
              className="btn-icon"
              onClick={handlePrevPage}
              disabled={currentPage <= 1 || loading}
              style={{ width: '28px', height: '28px', padding: 0 }}
              title="Halaman Sebelumnya"
              aria-label="Halaman Sebelumnya"
            >
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', minWidth: '85px', textAlign: 'center' }}>
              Halaman {currentPage} dari {totalPages}
            </span>
            <button
              type="button"
              className="btn-icon"
              onClick={handleNextPage}
              disabled={currentPage >= totalPages || loading}
              style={{ width: '28px', height: '28px', padding: 0 }}
              title="Halaman Berikutnya"
              aria-label="Halaman Berikutnya"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      {/* Main Viewport Area */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          overflow: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.25rem',
          backgroundColor: '#f1f5f9',
          position: 'relative',
        }}
      >
        {loading && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted, #64748b)' }}>
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--primary-color, #3b82f6)' }} />
            <span style={{ fontSize: '0.84rem' }}>Memuat pratinjau dokumen...</span>
          </div>
        )}

        {error && !loading && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', color: '#b91c1c', textAlign: 'center', maxWidth: '340px' }}>
            <AlertCircle size={32} style={{ color: '#ef4444' }} />
            <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>Pratinjau Tidak Dapat Dirender</div>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{error}</div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleDownload}
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem', marginTop: '0.25rem' }}
            >
              <Download size={14} style={{ marginRight: '4px' }} /> Unduh Berkas Asli
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            {/* Viewport PDF Canvas */}
            {isPdf && (
              <div
                style={{
                  boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
                  borderRadius: '4px',
                  backgroundColor: '#ffffff',
                  display: 'inline-block',
                }}
              >
                <canvas
                  ref={canvasRef}
                  style={{
                    display: 'block',
                    maxWidth: '100%',
                    height: 'auto',
                  }}
                />
              </div>
            )}

            {/* Viewport Gambar */}
            {isImage && imageSrc && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '100%',
                  height: '100%',
                }}
              >
                <img
                  src={imageSrc}
                  alt={fileName}
                  style={{
                    maxWidth: `${100 * zoomLevel}%`,
                    maxHeight: '100%',
                    transform: `rotate(${rotation}deg)`,
                    transition: 'transform 0.2s ease',
                    borderRadius: '4px',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.1)',
                  }}
                />
              </div>
            )}

            {/* Viewport Teks / CSV */}
            {isText && textContent !== null && (
              <pre
                style={{
                  width: '100%',
                  height: '100%',
                  backgroundColor: '#ffffff',
                  padding: '1rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  overflow: 'auto',
                  fontSize: '0.82rem',
                  fontFamily: 'Consolas, monospace',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  color: '#334155',
                }}
              >
                {textContent}
              </pre>
            )}

            {!isPdf && !isImage && !isText && (
              <div style={{ textAlign: 'center', color: '#64748b', fontSize: '0.84rem' }}>
                <FileText size={40} style={{ margin: '0 auto 0.5rem auto', opacity: 0.6 }} />
                <div>Pratinjau visual tidak tersedia untuk tipe berkas ini.</div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={handleDownload}
                  style={{ marginTop: '0.75rem', fontSize: '0.8rem' }}
                >
                  <Download size={14} style={{ marginRight: '4px' }} /> Unduh Berkas
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Floating/Fixed Toolbar Controls */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.5rem',
          padding: '0.5rem 1rem',
          backgroundColor: 'var(--bg-color, #f8fafc)',
          borderTop: '1px solid var(--border-color, #e2e8f0)',
          fontSize: '0.8rem',
        }}
      >
        <button
          type="button"
          className="btn-icon"
          onClick={handleZoomOut}
          disabled={loading || zoomLevel <= 0.5}
          title="Perkecil (-)"
          aria-label="Perkecil"
          style={{ width: '32px', height: '32px' }}
        >
          <ZoomOut size={16} />
        </button>

        <span style={{ minWidth: '45px', textAlign: 'center', fontWeight: 600, color: 'var(--text-main, #334155)' }}>
          {Math.round(zoomLevel * 100)}%
        </span>

        <button
          type="button"
          className="btn-icon"
          onClick={handleZoomIn}
          disabled={loading || zoomLevel >= 3.0}
          title="Perbesar (+)"
          aria-label="Perbesar"
          style={{ width: '32px', height: '32px' }}
        >
          <ZoomIn size={16} />
        </button>

        <div style={{ width: '1px', height: '16px', backgroundColor: 'var(--border-color, #cbd5e1)', margin: '0 0.25rem' }} />

        <button
          type="button"
          className="btn-icon"
          onClick={handleFitWidth}
          disabled={loading}
          title="Sesuaikan (100%)"
          aria-label="Sesuaikan"
          style={{ width: '32px', height: '32px' }}
        >
          <Maximize2 size={15} />
        </button>

        <button
          type="button"
          className="btn-icon"
          onClick={handleRotate}
          disabled={loading}
          title="Putar 90°"
          aria-label="Putar 90 derajat"
          style={{ width: '32px', height: '32px' }}
        >
          <RotateCw size={15} />
        </button>

        <div style={{ width: '1px', height: '16px', backgroundColor: 'var(--border-color, #cbd5e1)', margin: '0 0.25rem' }} />

        <button
          type="button"
          className="btn-icon"
          onClick={handleDownload}
          title="Unduh Dokumen Asli"
          aria-label="Unduh Dokumen Asli"
          style={{ width: '32px', height: '32px' }}
        >
          <Download size={15} />
        </button>
      </div>
    </div>
  );
}
