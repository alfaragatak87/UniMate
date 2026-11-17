import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const brandCss = read('src/brand-scope.css');

// Ambil token --v-* dari blok :root (terang) dan body.dark (gelap).
function blockOf(selector) {
  const start = brandCss.indexOf(`${selector} {`);
  assert.ok(start >= 0, `blok ${selector} tidak ditemukan`);
  return brandCss.slice(start, brandCss.indexOf('\n}', start));
}

function tokensOf(selector) {
  const tokens = {};
  for (const match of blockOf(selector).matchAll(/--v-([a-z-]+):\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function parseColor(value) {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], alpha: 1 };
  }
  const rgba = value.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
  assert.ok(rgba, `format warna tidak dikenal: ${value}`);
  return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) };
}

const toHex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

// Warna (boleh transparan) di atas latar solid: hasilnya warna solid yang benar-benar tampil.
function flatten(value, background) {
  const fg = parseColor(value);
  const bg = parseColor(background).rgb;
  return toHex(fg.rgb.map((channel, index) => Math.round(channel * fg.alpha + bg[index] * (1 - fg.alpha))));
}

const linear = (channel) => {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

// Rasio kontras WCAG 2.x; foreground transparan dihitung di atas background.
function ratio(foreground, background) {
  const a = luminance(parseColor(flatten(foreground, background)).rgb);
  const b = luminance(parseColor(background).rgb);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const themes = { terang: tokensOf(':root'), gelap: tokensOf('body.dark') };

for (const [name, t] of Object.entries(themes)) {
  test(`kontras teks (${name}): teks utama dan sekunder lolos 4.5:1 di kartu, tint, dan sidebar`, () => {
    for (const surface of ['surface', 'tint', 'sidebar']) {
      assert.ok(ratio(t.text, t[surface]) >= 4.5, `teks utama / ${surface}`);
      assert.ok(ratio(t.muted, t[surface]) >= 4.5, `teks sekunder / ${surface}`);
    }
    if (name === 'terang') {
      assert.ok(ratio(t.muted, t.bg) >= 4.5, 'teks sekunder / latar');
    }
  });

  test(`kontras aksi (${name}): putih di atas tombol dan hover >= 4.5:1`, () => {
    assert.ok(ratio('#ffffff', t.solid) >= 4.5, 'putih / tombol');
    assert.ok(ratio('#ffffff', t['solid-hover']) >= 4.5, 'putih / hover');
  });

  test(`kontras tautan (${name}): teks ungu, biru, dan teal di atas kartu >= 4.5:1`, () => {
    const tintOnCard = flatten(t['fg-bg'], t.surface);
    assert.ok(ratio(t.fg, tintOnCard) >= 4.5, 'ungu / tint');
    assert.ok(ratio(t.fg, t.surface) >= 4.5, 'ungu / kartu');
    assert.ok(ratio(t['blue-fg'], t.surface) >= 4.5, 'biru / kartu');
    assert.ok(ratio(t['teal-fg'], t.surface) >= 4.5, 'teal / kartu');
  });

  test(`komponen bukan teks (${name}): cincin fokus dan penanda >= 3:1 di atas kartu`, () => {
    assert.ok(ratio(t.focus, t.surface) >= 3, 'cincin fokus');
    assert.ok(ratio(t['blue-fg'], t.surface) >= 3, 'penanda biru');
    assert.ok(ratio(t['teal-fg'], t.surface) >= 3, 'penanda teal');
    assert.ok(ratio(t.fg, t.surface) >= 3, 'penanda ungu');
  });

  test(`garis dekoratif (${name}): teks tetap terbaca di atas garis dengan opasitas terkuat`, () => {
    const alpha = Number(t['art-opacity']);
    assert.ok(alpha > 0 && alpha <= 0.2, `opasitas ${alpha} harus rendah`);
    const [r, g, b] = parseColor(t.art).rgb;
    for (const surface of ['tint', 'surface', 'sidebar']) {
      const line = flatten(`rgba(${r}, ${g}, ${b}, ${alpha})`, t[surface]);
      assert.ok(ratio(t.muted, line) >= 4.5, `teks sekunder di atas garis pada ${surface}`);
      assert.ok(ratio(t.text, line) >= 4.5, `teks utama di atas garis pada ${surface}`);
    }
  });
}

test('tanpa gradasi di CSS dashboard, shell, token berlingkup, dan SVG dekoratif', () => {
  for (const file of ['src/brand-scope.css', 'src/pages/dashboard.css', 'src/components/layout.css']) {
    assert.ok(!/gradient\s*\(/i.test(read(file)), `${file} memuat gradient()`);
  }
  const artDir = new URL('src/assets/art/', root);
  const artFiles = readdirSync(artDir).filter((name) => name.endsWith('.svg'));
  assert.ok(artFiles.length >= 4, 'harus ada empat SVG garis');
  for (const name of artFiles) {
    const svg = readFileSync(new URL(name, artDir), 'utf8');
    assert.ok(!/gradient/i.test(svg), `${name} memuat gradient`);
    assert.ok(!/<(image|script|foreignObject)/i.test(svg), `${name} memuat elemen tak aman`);
    assert.ok(svg.length < 3000, `${name} terlalu besar (${svg.length} byte)`);
  }
});

test('pita garis: semua SVG yang dirujuk brand-scope.css ada, opasitas kuat tetap terbatas, ilustrasi tanpa gradasi', () => {
  const refs = [...brandCss.matchAll(/url\('\.\/assets\/art\/([a-z-]+\.svg)'\)/g)].map(m => m[1]);
  assert.ok(new Set(refs).size >= 5, 'harus ada minimal lima bentuk pita berbeda');
  const artNames = readdirSync(new URL('src/assets/art/', root));
  for (const name of refs) assert.ok(artNames.includes(name), `${name} dirujuk tetapi tidak ada`);
  for (const theme of Object.values(themes)) {
    const strong = Number(theme['art-strong']);
    assert.ok(strong > 0 && strong <= 0.7, `opasitas pita kuat ${strong} di luar batas`);
  }
  const illustration = read('src/components/StudyIllustration.jsx');
  assert.ok(!/<(linear|radial)Gradient|gradient\s*\(/i.test(illustration), 'ilustrasi memuat gradient');
  assert.ok(/aria-hidden="true"/.test(illustration), 'ilustrasi dekoratif harus aria-hidden');
  // dashboard.css dimuat setelah brand-scope.css, jadi ilustrasi harus dimatikan juga di sana untuk forced-colors.
  const dashCss = read('src/pages/dashboard.css');
  assert.ok(/@media \(forced-colors: active\)\s*\{\s*\.dash-focus \.dash-focus-art\s*\{\s*display:\s*none/.test(dashCss),
    'ilustrasi harus disembunyikan di forced-colors (dashboard.css)');
});

test('brand-scope.css hanya mendefinisikan token --v-* di :root dan body.dark (halaman lain tidak terpengaruh)', () => {
  for (const selector of [':root', 'body.dark']) {
    for (const match of blockOf(selector).matchAll(/^\s*(--[a-z0-9-]+):/gm)) {
      assert.ok(match[1].startsWith('--v-'), `${match[1]} didefinisikan global; hanya --v-* yang boleh`);
    }
  }
});

test('forced-colors mematikan garis dekoratif, termasuk garis sidebar yang diaktifkan media tinggi-jendela', () => {
  const start = brandCss.indexOf('@media (forced-colors: active)');
  assert.ok(start >= 0, 'blok forced-colors tidak ditemukan');
  const block = brandCss.slice(start);
  for (const selector of ['.top-header::before', '.sidebar::after', '.sidebar:not(.collapsed)::after', '.dash-focus::before', '.dash-panel::after', '.dash-focus-art']) {
    assert.ok(block.includes(selector), `${selector} tidak dimatikan di forced-colors`);
  }
  assert.ok(/display:\s*none/.test(block), 'forced-colors harus memakai display: none');
  assert.ok(/\.nav-item\.active\s*\{[^}]*outline:/.test(block), 'item sidebar aktif butuh penanda garis tepi di forced-colors');
});

test('penanda "Lengkapi" tetap terlihat saat dilipat dan di HP: latar titik memakai --flag-tone, bukan currentColor', () => {
  const layoutCss = read('src/components/layout.css');
  assert.ok(/\.nav-flag-dot\s*\{[^}]*background-color:\s*var\(--flag-tone,\s*currentColor\)/.test(layoutCss),
    'latar titik harus var(--flag-tone, currentColor); currentColor saja ikut putih saat color diganti');
  assert.ok(/\.nav-flag--danger\s*\{[^}]*--flag-tone:/.test(layoutCss), 'nada danger belum mendefinisikan --flag-tone');
  assert.ok(/\.nav-flag--warning\s*\{[^}]*--flag-tone:/.test(layoutCss), 'nada warning belum mendefinisikan --flag-tone');
  assert.ok(/\.nav-item\.active \.nav-flag\s*\{[^}]*--flag-tone:\s*#ffffff/.test(brandCss), 'item aktif (pil ungu) harus memakai titik putih');
});

test('animasi dashboard: ada animasi scan dan centang, tanpa looping', () => {
  const css = read('src/pages/dashboard.css');
  const animations = [...css.matchAll(/animation:\s*([^;]+);/g)].map((m) => m[1]);
  assert.ok(animations.length >= 2, 'harus ada animasi scan dan centang');
  for (const value of animations) {
    assert.ok(!/infinite/.test(value), `animasi berulang tanpa henti: ${value}`);
  }
});
