import assert from 'node:assert/strict';
import test from 'node:test';
import katex from 'katex';
import { INLINE_PATTERN, matchInlineMath, parseBlocks } from '../src/components/markdownBlocks.js';
import { getKatexOptions } from '../src/components/mathRender.js';

function inlineParts(text) {
  return text.split(INLINE_PATTERN).filter(part => part.length > 0);
}

test('blok rumus $$ satu baris dan beberapa baris dikenali', () => {
  const blocks = parseBlocks('Rumusnya:\n\n$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$\n\nSelesai.');
  assert.deepEqual(blocks.map(block => block.type), ['p', 'math', 'p']);
  assert.equal(blocks[1].text, 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');

  const multi = parseBlocks('$$\n\\int_0^1 x^2\\,dx\n= \\frac{1}{3}\n$$');
  assert.equal(multi.length, 1);
  assert.equal(multi[0].type, 'math');
  assert.equal(multi[0].text, '\\int_0^1 x^2\\,dx\n= \\frac{1}{3}');
});

test('blok rumus \\[ ... \\] dikenali', () => {
  const blocks = parseBlocks('\\[ E = mc^2 \\]');
  assert.deepEqual(blocks, [{ type: 'math', text: 'E = mc^2' }]);
});

test('$$ tanpa penutup tetap paragraf biasa dan tidak menelan sisa jawaban', () => {
  const blocks = parseBlocks('$$ belum ditutup\n\n- item satu');
  assert.deepEqual(blocks.map(block => block.type), ['p', 'ul']);
});

test('blok rumus kosong dibuang tanpa membuat loop tak berujung', () => {
  const blocks = parseBlocks('$$$$\n\nTeks');
  assert.deepEqual(blocks.map(block => block.type), ['p']);
});

test('rumus sebaris dikenali dari $...$ dan \\(...\\)', () => {
  const parts = inlineParts('Luas lingkaran $A = \\pi r^2$ dan keliling \\(K = 2\\pi r\\) ya.');
  assert.deepEqual(parts.map(matchInlineMath).filter(Boolean), ['A = \\pi r^2', 'K = 2\\pi r']);
});

test('tanda * di dalam rumus tidak dibaca sebagai huruf miring', () => {
  const parts = inlineParts('Hasil $a*b*c$ benar.');
  assert.deepEqual(parts.map(matchInlineMath).filter(Boolean), ['a*b*c']);
});

test('tanda dolar untuk harga tidak dianggap rumus', () => {
  for (const text of ['Harga $5 dan $10 saja', 'Bayar $ 5 lalu $ 6', 'Total $5-$10', 'Kurs 1$ = Rp16.000']) {
    assert.deepEqual(inlineParts(text).map(matchInlineMath).filter(Boolean), [], text);
  }
});

test('rumus tidak diurai di dalam blok kode atau kode sebaris', () => {
  const blocks = parseBlocks('```\n$$ x $$\n```');
  assert.deepEqual(blocks.map(block => block.type), ['code']);
  const parts = inlineParts('contoh `$x$` saja');
  assert.deepEqual(parts.map(matchInlineMath).filter(Boolean), []);
});

test('opsi KaTeX menggambar rumus umum soal kuliah tanpa galat', () => {
  const formulas = [
    '\\frac{a}{b} + \\sqrt{x^2 + y^2}',
    '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}',
    '\\int_{0}^{\\infty} e^{-x}\\,dx = 1',
    '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1',
    '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
    '\\begin{aligned} 2x + 3 &= 11 \\\\ x &= 4 \\end{aligned}',
    '\\bar{x} = \\frac{1}{n}\\sum x_i,\\; \\sigma^2 = \\frac{\\sum (x_i-\\bar{x})^2}{n}',
    'P(A \\mid B) = \\frac{P(B \\mid A)P(A)}{P(B)}',
  ];
  for (const tex of formulas) {
    const html = katex.renderToString(tex, getKatexOptions(true));
    assert.match(html, /class="katex-display"/u, tex);
    assert.match(html, /<math/u, tex);
  }
});

test('LaTeX tidak valid memunculkan galat agar tampilan jatuh ke teks apa adanya', () => {
  assert.throws(() => katex.renderToString('\\frac{a}{', getKatexOptions(false)));
  assert.throws(() => katex.renderToString('\\undefinedcommand{x}', getKatexOptions(false)));
});

test('perintah berbahaya dari model tidak menjadi tautan atau elemen aktif', () => {
  const attacks = [
    '\\href{javascript:alert(1)}{klik}',
    '\\url{javascript:alert(1)}',
    '\\includegraphics{http://contoh.invalid/x.png}',
    '\\htmlClass{a}{x}',
    '\\htmlData{k=v}{x}',
  ];
  for (const tex of attacks) {
    let html = '';
    try {
      html = katex.renderToString(tex, getKatexOptions(false));
    } catch {
      continue; // ditolak: aman
    }
    assert.equal(/<a[\s>]/u.test(html), false, tex);
    assert.equal(/<img[\s>]/u.test(html), false, tex);
    assert.equal(/javascript:/iu.test(html.replace(/<annotation[\s\S]*?<\/annotation>/gu, '')), false, tex);
  }
});

test('makro yang meledak ditolak oleh batas ekspansi', () => {
  const bomb = '\\def\\a{\\b\\b}\\def\\b{\\c\\c}\\def\\c{\\d\\d}\\def\\d{\\e\\e}\\def\\e{\\f\\f}\\def\\f{\\g\\g}\\def\\g{\\h\\h}\\def\\h{\\i\\i}\\def\\i{\\j\\j}\\def\\j{\\k\\k}\\def\\k{x}\\a\\a\\a\\a';
  assert.throws(() => katex.renderToString(bomb, getKatexOptions(false)));
});
