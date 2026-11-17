import { getOfficeInfo } from './fileVersions.js';

/*
 * Pratinjau Word (.docx) hanya-baca di dalam UniMate memakai docx-preview (dimuat malas). Isi dokumen tidak tepercaya,
 * jadi hasil render selalu dibersihkan: tautan dimatikan, elemen aktif dibuang, dan sumber eksternal (gambar, font, CSS)
 * dihapus supaya pratinjau tidak membuat koneksi keluar. Berkas yang dipratinjau tidak pernah diubah atau dikirim.
 */

export const DOCX_PREVIEW_NOTE = 'Mirip dengan Word, belum tentu identik. File tidak berubah.';
export const DOCX_PREVIEW_TIMEOUT_MS = 20000;

// Opsi render. altChunk dimatikan karena merender HTML dari dokumen ke iframe; gambar dijadikan data: agar sesuai CSP.
export const DOCX_PREVIEW_OPTIONS = Object.freeze({
  className: 'docx',
  inWrapper: true,
  ignoreLastRenderedPageBreak: true,
  renderHeaders: true,
  renderFooters: true,
  renderFootnotes: true,
  renderEndnotes: true,
  renderChanges: false,
  renderComments: false,
  renderAltChunks: false,
  useBase64URL: true,
  debug: false,
  experimental: false,
});

const REMOVED_TAGS = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'FORM', 'VIDEO', 'AUDIO', 'SOURCE', 'BASE', 'META']);
const URL_ATTRIBUTES = new Set(['src', 'href', 'xlink:href', 'srcset', 'poster', 'data', 'action', 'formaction']);
const EXTERNAL_URL_PATTERN = /url\(\s*(?!['"]?data:)[^)]*\)/giu;
const IMPORT_PATTERN = /@import[^;]*;?/giu;

// Hanya .docx yang dapat dipratinjau; .doc lama tidak didukung engine ini.
export function canPreviewDocx(fileName) {
  return getOfficeInfo(fileName)?.extension === 'docx';
}

// Membuang url() yang bukan data: dan @import dari teks CSS.
export function sanitizeStyleText(text) {
  if (typeof text !== 'string') return '';
  return text.replace(IMPORT_PATTERN, '').replace(EXTERNAL_URL_PATTERN, 'none');
}

function isAllowedUrl(value) {
  return typeof value === 'string' && /^\s*data:/iu.test(value);
}

function sanitizeElement(element) {
  const tag = String(element.tagName ?? '').toUpperCase();
  if (REMOVED_TAGS.has(tag)) {
    element.remove();
    return;
  }
  for (const name of element.getAttributeNames()) {
    const lower = name.toLowerCase();
    const value = element.getAttribute(name);
    if (lower.startsWith('on')) {
      element.removeAttribute(name);
    } else if (tag === 'A' && (lower === 'href' || lower === 'target' || lower === 'ping')) {
      // Tautan di dokumen hanya teks: HashRouter akan salah membaca "#bookmark", dan tautan luar tidak boleh terbuka.
      element.removeAttribute(name);
    } else if (URL_ATTRIBUTES.has(lower) && !isAllowedUrl(value)) {
      element.removeAttribute(name);
    } else if (lower === 'style' && typeof value === 'string') {
      element.setAttribute(name, sanitizeStyleText(value));
    }
  }
  // Gambar yang sumbernya eksternal kehilangan src di atas; hapus agar tidak tampil sebagai ikon gambar rusak.
  if (tag === 'IMG' && !element.getAttribute('src')) element.remove();
}

// Membersihkan hasil render di dalam root (isi dokumen) dan elemen <style> di styleRoot. Root sendiri tidak diubah.
export function sanitizeRenderedPreview(root, styleRoot = root) {
  for (const element of Array.from(root.querySelectorAll('*'))) sanitizeElement(element);
  for (const style of Array.from(styleRoot.querySelectorAll('style'))) {
    style.textContent = sanitizeStyleText(style.textContent);
  }
}

async function loadEngine() {
  return import('docx-preview');
}

function withTimeout(promise, ms) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('docx_preview_timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/*
 * Merender blob .docx ke bodyContainer (halaman) dan styleContainer (gaya). Melempar bila gagal atau melewati batas
 * waktu; pemanggil menampilkan pesan dan tombol unduh atau buka di Word.
 */
export async function renderDocxPreview(blob, bodyContainer, styleContainer, { loadEngine: load = loadEngine, timeoutMs = DOCX_PREVIEW_TIMEOUT_MS } = {}) {
  if (!blob || typeof blob.size !== 'number' || blob.size === 0) throw new Error('docx_preview_empty');
  const engine = await load();
  await withTimeout(engine.renderAsync(blob, bodyContainer, styleContainer, { ...DOCX_PREVIEW_OPTIONS }), timeoutMs);
  sanitizeRenderedPreview(bodyContainer, styleContainer);
}
