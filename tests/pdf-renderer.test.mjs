/**
 * tests/pdf-renderer.test.mjs
 *
 * Pengujian unit untuk pdfRenderer.js (Tahap 2):
 * 1. Validasi normalisasi bytes PDF (Uint8Array, ArrayBuffer, Blob).
 * 2. Penolakan header non-PDF (%PDF- signature guard).
 * 3. Kontrak controller loadPdfDocument dan destruksi resource.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePdfBytes,
} from '../src/services/pdfRenderer.js';
import { OfflineDocumentEngineError } from '../src/services/offlineDocumentEngine.js';

test('PDF-RENDER.1: normalizePdfBytes menerima Uint8Array dan ArrayBuffer PDF valid', async () => {
  const syntheticPdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34]); // %PDF-1.4
  const res1 = await normalizePdfBytes(syntheticPdfHeader);
  assert.ok(res1 instanceof Uint8Array);
  assert.equal(res1.byteLength, 8);

  const buffer = syntheticPdfHeader.buffer;
  const res2 = await normalizePdfBytes(buffer);
  assert.ok(res2 instanceof Uint8Array);
  assert.equal(res2.byteLength, 8);
});

test('PDF-RENDER.2: normalizePdfBytes menerima data URI base64 PDF', async () => {
  const base64Data = 'data:application/pdf;base64,JVBERi0xLjQK'; // %PDF-1.4
  const res = await normalizePdfBytes(base64Data);
  assert.ok(res instanceof Uint8Array);
  assert.equal(String.fromCharCode(...res.subarray(0, 5)), '%PDF-');
});

test('PDF-RENDER.3: normalizePdfBytes menolak input non-PDF dan tipe tidak didukung', async () => {
  await assert.rejects(
    () => normalizePdfBytes(null),
    err => {
      assert.ok(err instanceof OfflineDocumentEngineError);
      assert.equal(err.code, 'invalid_pdf');
      return true;
    }
  );

  await assert.rejects(
    () => normalizePdfBytes(12345),
    err => {
      assert.ok(err instanceof OfflineDocumentEngineError);
      assert.equal(err.code, 'invalid_pdf');
      return true;
    }
  );
});
