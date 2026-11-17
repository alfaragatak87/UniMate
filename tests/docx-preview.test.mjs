import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DOCX_PREVIEW_OPTIONS,
  canPreviewDocx,
  renderDocxPreview,
  sanitizeRenderedPreview,
  sanitizeStyleText,
} from '../src/services/docxPreview.js';

// DOM tiruan minimal: cukup untuk querySelectorAll, atribut, remove, dan textContent.
function el(tagName, attributes = {}, textContent = '') {
  return {
    tagName,
    attributes: { ...attributes },
    textContent,
    removed: false,
    getAttributeNames() { return Object.keys(this.attributes); },
    getAttribute(name) { return this.attributes[name] ?? null; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    removeAttribute(name) { delete this.attributes[name]; },
    remove() { this.removed = true; },
  };
}

function container(children) {
  return {
    querySelectorAll(selector) {
      const live = children.filter(child => !child.removed);
      return selector === '*' ? live : live.filter(child => child.tagName.toLowerCase() === selector);
    },
  };
}

const DATA_PNG = 'data:image/png;base64,AAAA';

test('canPreviewDocx hanya menerima .docx', () => {
  assert.equal(canPreviewDocx('Laporan.docx'), true);
  assert.equal(canPreviewDocx('LAPORAN.DOCX'), true);
  assert.equal(canPreviewDocx('lama.doc'), false);
  assert.equal(canPreviewDocx('data.xlsx'), false);
  assert.equal(canPreviewDocx('slide.pptx'), false);
  assert.equal(canPreviewDocx('catatan.txt'), false);
  assert.equal(canPreviewDocx(''), false);
  assert.equal(canPreviewDocx(null), false);
});

test('opsi render mematikan altChunk, komentar, dan perubahan; gambar menjadi data URL', () => {
  assert.equal(DOCX_PREVIEW_OPTIONS.renderAltChunks, false);
  assert.equal(DOCX_PREVIEW_OPTIONS.renderComments, false);
  assert.equal(DOCX_PREVIEW_OPTIONS.renderChanges, false);
  assert.equal(DOCX_PREVIEW_OPTIONS.useBase64URL, true);
  assert.equal(DOCX_PREVIEW_OPTIONS.debug, false);
  assert.equal(Object.isFrozen(DOCX_PREVIEW_OPTIONS), true);
});

test('sanitizeStyleText membuang url() non-data dan @import tetapi mempertahankan data URL', () => {
  const css = `@import url("https://evil.test/a.css"); .a{background:url(https://evil.test/x.png)} .b{background:url("data:image/png;base64,AAAA")} .c{color:red}`;
  const clean = sanitizeStyleText(css);
  assert.ok(!clean.includes('evil.test'));
  assert.ok(!clean.includes('@import'));
  assert.ok(clean.includes('url("data:image/png;base64,AAAA")'));
  assert.ok(clean.includes('.c{color:red}'));
  assert.equal(sanitizeStyleText(undefined), '');
});

test('sanitizeRenderedPreview mematikan tautan dan membuang elemen aktif', () => {
  const link = el('A', { href: 'https://evil.test', target: '_blank', ping: 'https://evil.test/p' }, 'klik');
  const bookmark = el('A', { href: '#bab-1' }, 'ke bab');
  const iframe = el('IFRAME', { srcdoc: '<p>x</p>' });
  const script = el('SCRIPT', {}, 'alert(1)');
  const stylesheet = el('LINK', { href: 'https://evil.test/a.css', rel: 'stylesheet' });
  const root = container([link, bookmark, iframe, script, stylesheet]);

  sanitizeRenderedPreview(root);

  assert.deepEqual(link.attributes, {});
  assert.deepEqual(bookmark.attributes, {});
  assert.equal(iframe.removed, true);
  assert.equal(script.removed, true);
  assert.equal(stylesheet.removed, true);
});

test('sanitizeRenderedPreview menyisakan hanya sumber data: dan membuang handler on*', () => {
  const external = el('IMG', { src: 'https://evil.test/pixel.gif', srcset: 'https://evil.test/a.png 2x' });
  const embedded = el('IMG', { src: DATA_PNG });
  const svgImage = el('image', { href: 'https://evil.test/v.png', 'xlink:href': 'https://evil.test/v.png' });
  const handler = el('DIV', { onclick: 'alert(1)', onmouseover: 'x()', class: 'keep' });
  const styled = el('SPAN', { style: 'color:red;background:url(https://evil.test/b.png)' });
  const root = container([external, embedded, svgImage, handler, styled]);

  sanitizeRenderedPreview(root);

  assert.deepEqual(external.attributes, {});
  assert.equal(external.removed, true);
  assert.equal(embedded.removed, false);
  assert.equal(embedded.attributes.src, DATA_PNG);
  assert.deepEqual(svgImage.attributes, {});
  assert.deepEqual(handler.attributes, { class: 'keep' });
  assert.ok(styled.attributes.style.includes('color:red'));
  assert.ok(!styled.attributes.style.includes('evil.test'));
});

test('sanitizeRenderedPreview membersihkan elemen <style> di wadah gaya', () => {
  const style = el('STYLE', {}, '.x{background:url(https://evil.test/z.png)} .y{color:blue}');
  const body = container([]);
  const styles = {
    querySelectorAll(selector) { return selector === 'style' ? [style] : []; },
  };

  sanitizeRenderedPreview(body, styles);

  assert.ok(!style.textContent.includes('evil.test'));
  assert.ok(style.textContent.includes('.y{color:blue}'));
});

test('renderDocxPreview memanggil engine dengan opsi aman lalu membersihkan hasil', async () => {
  const link = el('A', { href: 'https://evil.test' }, 'tautan');
  const body = container([link]);
  const styles = container([]);
  let received = null;
  const engine = {
    async renderAsync(blob, bodyContainer, styleContainer, options) {
      received = { blob, bodyContainer, styleContainer, options };
    },
  };
  const blob = { size: 10 };

  await renderDocxPreview(blob, body, styles, { loadEngine: async () => engine });

  assert.equal(received.blob, blob);
  assert.equal(received.bodyContainer, body);
  assert.equal(received.styleContainer, styles);
  assert.equal(received.options.renderAltChunks, false);
  assert.notEqual(received.options, DOCX_PREVIEW_OPTIONS);
  assert.deepEqual(link.attributes, {});
});

test('renderDocxPreview menolak blob kosong dan melempar bila engine gagal', async () => {
  const body = container([]);
  await assert.rejects(() => renderDocxPreview({ size: 0 }, body, body, { loadEngine: async () => ({}) }), /docx_preview_empty/u);
  await assert.rejects(() => renderDocxPreview(null, body, body, { loadEngine: async () => ({}) }), /docx_preview_empty/u);
  const failing = { async renderAsync() { throw new Error('rusak'); } };
  await assert.rejects(() => renderDocxPreview({ size: 5 }, body, body, { loadEngine: async () => failing }), /rusak/u);
});

test('renderDocxPreview berhenti setelah batas waktu', async () => {
  const body = container([]);
  const hanging = { renderAsync: () => new Promise(() => {}) };
  await assert.rejects(
    () => renderDocxPreview({ size: 5 }, body, body, { loadEngine: async () => hanging, timeoutMs: 20 }),
    /docx_preview_timeout/u,
  );
});
