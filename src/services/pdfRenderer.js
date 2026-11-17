/**
 * src/services/pdfRenderer.js
 *
 * Layanan rendering halaman PDF ke HTML5 Canvas secara 100% lokal
 * menggunakan PDF.js yang sudah terpaket di UniMate.
 *
 * Mencegah isu layar kosong (blank screen) yang terjadi akibat pemakaian
 * <iframe> Data URL di Electron dan browser Web/PWA.
 */

import {
  resolveOfflineDocumentAssetPaths,
  OfflineDocumentEngineError,
} from './offlineDocumentEngine.js';

let cachedPdfjs = null;

async function getPdfjs() {
  if (cachedPdfjs) return cachedPdfjs;
  const assets = resolveOfflineDocumentAssetPaths();
  const pdfModule = await import(assets.pdfModule);
  const pdfjs = pdfModule.default || pdfModule;
  pdfjs.GlobalWorkerOptions.workerSrc = assets.pdfWorker;
  cachedPdfjs = pdfjs;
  return cachedPdfjs;
}

/**
 * Normalisasi input menjadi Uint8Array
 */
export async function normalizePdfBytes(input) {
  if (input instanceof Uint8Array) {
    return input;
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    const buffer = await input.arrayBuffer();
    return new Uint8Array(buffer);
  }
  if (typeof input === 'string') {
    if (input.startsWith('data:')) {
      const base64 = input.split(',')[1];
      const binaryStr = atob(base64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return bytes;
    }
    // Asumsi URL
    const res = await fetch(input);
    const buffer = await res.arrayBuffer();
    return new Uint8Array(buffer);
  }
  throw new OfflineDocumentEngineError('invalid_pdf');
}

/**
 * Memuat dokumen PDF dan mengembalikan controller untuk rendering halaman
 */
export async function loadPdfDocument(input, options = {}) {
  const bytes = await normalizePdfBytes(input);
  if (bytes.byteLength < 5 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') {
    throw new OfflineDocumentEngineError('invalid_pdf');
  }

  const pdfjs = await getPdfjs();
  const assets = resolveOfflineDocumentAssetPaths();

  const loadingTask = pdfjs.getDocument({
    data: bytes,
    standardFontDataUrl: assets.pdfStandardFonts,
    wasmUrl: assets.pdfWasm,
    imageResourcesPath: assets.pdfImageDecoders,
    disableAutoFetch: true,
    disableStream: true,
    isEvalSupported: false,
    useSystemFonts: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  let currentRenderTask = null;

  return {
    numPages,
    pdfDoc,

    /**
     * Render satu halaman ke canvas tertentu
     */
    async renderPage(pageNumber, canvas, renderOptions = {}) {
      if (!canvas) return;
      if (pageNumber < 1 || pageNumber > numPages) {
        throw new OfflineDocumentEngineError('invalid_page_selection');
      }

      // Batalkan render yang sedang berlangsung pada canvas yang sama
      if (currentRenderTask) {
        try {
          currentRenderTask.cancel();
        } catch (_) {}
        currentRenderTask = null;
      }

      const {
        scale = 1.0,
        rotation = 0,
        signal = null,
      } = renderOptions;

      if (signal?.aborted) return;

      const page = await pdfDoc.getPage(pageNumber);
      if (signal?.aborted) return;

      const baseViewport = page.getViewport({ scale, rotation });
      
      const width = Math.max(1, Math.ceil(baseViewport.width));
      const height = Math.max(1, Math.ceil(baseViewport.height));

      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new OfflineDocumentEngineError('canvas_unavailable');

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);

      const renderContext = {
        canvasContext: context,
        viewport: baseViewport,
      };

      const task = page.render(renderContext);
      currentRenderTask = task;

      try {
        await task.promise;
      } catch (err) {
        if (err?.name === 'RenderingCancelledException' || signal?.aborted) {
          // Pembatalan biasa saat ganti halaman, bukan galat fatal
          return;
        }
        throw err;
      } finally {
        if (currentRenderTask === task) {
          currentRenderTask = null;
        }
      }
    },

    /**
     * Bersihkan resource dokumen dari memori
     */
    destroy() {
      if (currentRenderTask) {
        try { currentRenderTask.cancel(); } catch (_) {}
      }
      try {
        pdfDoc.destroy();
      } catch (_) {}
    },
  };
}
