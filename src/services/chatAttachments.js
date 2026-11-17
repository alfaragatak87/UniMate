import { AI_LIMITS } from '../../shared/ai/contracts.mjs';

/*
 * Lampiran AI Chat. Semua pembacaan berkas terjadi di perangkat (pdfjs-dist dan tesseract.js offline
 * lewat offlineScanner); yang keluar hanyalah teks hasil baca, dan hanya setelah pengguna mengizinkan
 * tiap berkas. Berkas asli tidak pernah dikirim ke penyedia AI.
 */
export const CHAT_ATTACHMENT_LIMITS = Object.freeze({
  MAX_FILES: AI_LIMITS.CHAT_ATTACHMENTS,
  MAX_FILE_BYTES: AI_LIMITS.DOCUMENT_BYTES,
  MAX_TEXT_FILE_BYTES: 1024 * 1024,
  MAX_TEXT_CHARACTERS: AI_LIMITS.CHAT_ATTACHMENT_CHARACTERS,
});

export const CHAT_ATTACHMENT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.bmp,.txt,.md';

const EXTENSION_KINDS = Object.freeze({
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  bmp: 'image',
  txt: 'text',
  md: 'text',
});

const TRUNCATION_MARKER = '\n[...teks dipotong karena terlalu panjang]';

// Karakter kontrol selain tab, baris baru, dan carriage return.
function isDisallowedControlCode(code) {
  return code <= 0x08 || code === 0x0B || code === 0x0C || (code >= 0x0E && code <= 0x1F) || code === 0x7F;
}

function stripCharacters(text, shouldRemove, replacement = '') {
  let result = '';
  for (const character of text) {
    result += shouldRemove(character.codePointAt(0)) ? replacement : character;
  }
  return result;
}

const ERROR_MESSAGES = Object.freeze({
  unsupported: 'Jenis berkas tidak didukung. Pakai PDF, gambar (PNG, JPG, WEBP, BMP), TXT, atau MD.',
  too_large: 'Ukuran berkas terlalu besar (maksimal 10 MB).',
  too_large_text: 'Berkas teks terlalu besar (maksimal 1 MB).',
  empty: 'Tidak ada teks yang dapat dibaca dari berkas ini.',
  limit: `Maksimal ${CHAT_ATTACHMENT_LIMITS.MAX_FILES} berkas per pesan.`,
  cancelled: 'Pembacaan berkas dibatalkan.',
  invalid_encoding: 'Berkas teks tidak dapat dibaca. Pastikan berformat teks UTF-8.',
  image_too_large: 'Resolusi gambar terlalu besar untuk dibaca.',
  failed: 'Berkas tidak dapat dibaca. Coba berkas lain.',
});

// Kode galat offlineScanner yang diterjemahkan ke kode lampiran (pesan internal tidak diteruskan).
const SCANNER_ERROR_CODES = Object.freeze({
  unsupported_file: 'unsupported',
  invalid_image: 'unsupported',
  file_too_large: 'too_large',
  empty_content: 'empty',
  request_cancelled: 'cancelled',
  image_dimension_limit_exceeded: 'image_too_large',
  invalid_encoding: 'invalid_encoding',
});

export class ChatAttachmentError extends Error {
  constructor(code) {
    const safeCode = Object.hasOwn(ERROR_MESSAGES, code) ? code : 'failed';
    super(ERROR_MESSAGES[safeCode]);
    this.name = 'ChatAttachmentError';
    this.code = safeCode;
  }
}

export function getChatAttachmentErrorMessage(code) {
  return ERROR_MESSAGES[code] ?? ERROR_MESSAGES.failed;
}

function extensionOf(name) {
  const match = /\.([A-Za-z0-9]+)$/u.exec(String(name ?? ''));
  return match ? match[1].toLowerCase() : '';
}

export function classifyChatAttachment(file) {
  return EXTENSION_KINDS[extensionOf(file?.name)] ?? null;
}

export function normalizeAttachmentName(name) {
  const base = String(name ?? '').split(/[\\/]/u).pop() ?? '';
  const cleaned = stripCharacters(base, code => code <= 0x1F || code === 0x7F || code === 0x22, ' ').trim();
  return (cleaned || 'berkas').slice(0, AI_LIMITS.CHAT_ATTACHMENT_NAME_CHARACTERS);
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/*
 * Memilah berkas yang akan dibaca dan yang ditolak (beserta alasannya) sebelum pemrosesan berat.
 * existingCount = jumlah lampiran yang sudah ada pada pesan ini.
 */
export function planChatAttachmentBatch(existingCount, files) {
  const accepted = [];
  const rejected = [];
  for (const file of Array.from(files ?? [])) {
    const kind = classifyChatAttachment(file);
    let reason = null;
    if (!kind) reason = ERROR_MESSAGES.unsupported;
    else if (!(file.size > 0)) reason = ERROR_MESSAGES.empty;
    else if (file.size > (kind === 'text' ? CHAT_ATTACHMENT_LIMITS.MAX_TEXT_FILE_BYTES : CHAT_ATTACHMENT_LIMITS.MAX_FILE_BYTES)) {
      reason = kind === 'text' ? ERROR_MESSAGES.too_large_text : ERROR_MESSAGES.too_large;
    } else if (existingCount + accepted.length >= CHAT_ATTACHMENT_LIMITS.MAX_FILES) reason = ERROR_MESSAGES.limit;

    if (reason === null) accepted.push(file);
    else rejected.push({ name: normalizeAttachmentName(file?.name), reason });
  }
  return { accepted, rejected };
}

function tidyText(value) {
  return stripCharacters(String(value ?? '').replace(/\r\n?/gu, '\n'), isDisallowedControlCode)
    .replace(/[ \t]+\n/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

function toAttachmentError(error) {
  if (error instanceof ChatAttachmentError) return error;
  return new ChatAttachmentError(SCANNER_ERROR_CODES[error?.code] ?? 'failed');
}

function assertNotCancelled(signal) {
  if (signal?.aborted) throw new ChatAttachmentError('cancelled');
}

async function readTextFile(file) {
  if (file.size > CHAT_ATTACHMENT_LIMITS.MAX_TEXT_FILE_BYTES) throw new ChatAttachmentError('too_large_text');
  const text = await file.text();
  // NUL menandakan berkas biner yang hanya diganti ekstensinya.
  if (text.includes('\u0000')) throw new ChatAttachmentError('invalid_encoding');
  return text;
}

async function loadDefaultProcessor() {
  const scanner = await import('./offlineScanner.js');
  return scanner.processOfflineScannerFile;
}

/*
 * Membaca satu berkas menjadi teks untuk dikirim sebagai lampiran chat.
 * PDF dan gambar lewat mesin offline UniMate (OCR bila perlu); TXT/MD dibaca langsung.
 */
export async function extractChatAttachment(file, options = {}) {
  const { processFile = null, signal } = options;
  const kind = classifyChatAttachment(file);
  if (!kind) throw new ChatAttachmentError('unsupported');
  assertNotCancelled(signal);

  let rawText;
  try {
    if (kind === 'text') {
      rawText = await readTextFile(file);
    } else {
      const process = processFile ?? await loadDefaultProcessor();
      const result = await process(file, { signal });
      rawText = result?.textPreview?.fullText;
    }
  } catch (error) {
    throw toAttachmentError(error);
  }
  assertNotCancelled(signal);

  const normalized = tidyText(rawText);
  if (normalized.length === 0) throw new ChatAttachmentError('empty');

  const limit = CHAT_ATTACHMENT_LIMITS.MAX_TEXT_CHARACTERS;
  const truncated = normalized.length > limit;
  const text = truncated
    ? `${normalized.slice(0, limit - TRUNCATION_MARKER.length).trimEnd()}${TRUNCATION_MARKER}`
    : normalized;

  return Object.freeze({
    name: normalizeAttachmentName(file.name),
    kind,
    size: file.size,
    mimeType: typeof file.type === 'string' ? file.type : '',
    text,
    totalCharacters: normalized.length,
    truncated,
  });
}

// Bentuk yang dikirim ke AI: hanya nama dan teks. Tidak ada ukuran, jenis, atau isi biner.
export function toAttachmentPayload(attachments) {
  return attachments.map(({ name, text }) => ({ name, text }));
}
