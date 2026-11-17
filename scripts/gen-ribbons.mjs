// Generator pita garis bergelombang. Jalankan: node scripts/gen-ribbons.mjs (menulis ulang src/assets/art/ribbon-*.svg).
// Pita = N garis yang diinterpolasi antara dua kurva Bezier kubik A dan B (B berpilin terhadap A),
// opasitas tiap garis bervariasi (tebal di tengah). Satu warna (#000) karena dipakai sebagai mask CSS:
// warna nyata dan opasitas akhir diatur token di brand-scope.css. Tanpa gradient.
import { writeFileSync } from 'node:fs';

const OUT = new URL('../src/assets/art/', import.meta.url);
const r = n => (Math.round(n * 10) / 10).toString().replace(/^0\./, '.').replace(/^-0\./, '-.');
const lerp = (a, b, t) => a + (b - a) * t;

function ribbon({ a, b, n, min = 0.18, max = 0.85 }) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = a.map((v, k) => lerp(v, b[k], t));
    const alpha = min + (max - min) * Math.sin(Math.PI * t);
    out.push(`<path d="M${r(p[0])} ${r(p[1])}C${r(p[2])} ${r(p[3])} ${r(p[4])} ${r(p[5])} ${r(p[6])} ${r(p[7])}" stroke-opacity="${r(alpha)}"/>`);
  }
  return out.join('');
}

function svg({ w, h, fills = [], ribbons }) {
  const fillPaths = fills.map(f => `<path d="${f.d}" fill-opacity="${f.o}"/>`).join('');
  const lines = ribbons.map(ribbon).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${fillPaths}<g fill="none" stroke="#000" stroke-width="1.1">${lines}</g></svg>`;
}

const ART = {
  // Header: pita melengkung dari kiri bawah, menukik di tengah, keluar di kanan atas.
  'ribbon-header': svg({ w: 900, h: 120, ribbons: [
    { a: [0, 40, 260, 150, 520, 120, 820, -30], b: [0, 95, 270, -30, 560, 150, 880, -40], n: 24 },
  ] }),
  // Sidebar: bidang gelombang solid di dasar + pita lebar yang menyapu ke kanan bawah.
  'ribbon-sidebar': svg({ w: 280, h: 300, fills: [
    { d: 'M0 190C70 140 150 210 280 290V300H0Z', o: '.28' },
    { d: 'M0 240C90 210 180 260 280 250V300H0Z', o: '.22' },
  ], ribbons: [
    { a: [-10, 150, 90, 60, 170, 210, 290, 250], b: [-10, 240, 100, 120, 190, 290, 290, 190], n: 22 },
  ] }),
  // Banner: bukit solid di kanan bawah + pita naik dari bawah tengah ke kanan atas (di belakang ilustrasi).
  'ribbon-banner': svg({ w: 900, h: 220, fills: [
    { d: 'M380 220C520 150 640 190 760 158C830 140 870 118 900 100V220Z', o: '.2' },
  ], ribbons: [
    { a: [240, 232, 460, 120, 660, 60, 910, 18], b: [300, 232, 530, 205, 700, 30, 910, 150], n: 26 },
  ] }),
  // Sudut panel A: pita naik tajam ke kanan bawah (seperti panel IPS pada referensi).
  'ribbon-corner-a': svg({ w: 420, h: 200, fills: [
    { d: 'M110 200C250 182 340 118 420 58V200Z', o: '.2' },
  ], ribbons: [
    { a: [0, 202, 150, 190, 300, 118, 430, 18], b: [40, 210, 210, 168, 320, 172, 430, 92], n: 18 },
  ] }),
  // Sudut panel C: pita turun dari kanan atas ke bawah tengah, bukit solid hanya menempel tepi kanan dan bawah.
  'ribbon-corner-c': svg({ w: 420, h: 200, fills: [
    { d: 'M190 200C280 176 350 156 420 112V200Z', o: '.2' },
  ], ribbons: [
    { a: [430, 84, 330, 118, 240, 112, 80, 212], b: [430, 144, 350, 192, 220, 150, 150, 212], n: 18 },
  ] }),
  // Sudut panel B: gelombang rendah memanjang di dasar (seperti panel mata kuliah pada referensi).
  'ribbon-corner-b': svg({ w: 700, h: 120, fills: [
    { d: 'M150 120C350 82 520 108 700 68V120Z', o: '.18' },
  ], ribbons: [
    { a: [0, 122, 200, 58, 400, 140, 700, 38], b: [0, 108, 220, 122, 430, 48, 700, 92], n: 16 },
  ] }),
};

for (const [name, content] of Object.entries(ART)) {
  writeFileSync(new URL(`${name}.svg`, OUT), content);
  console.log(name, content.length, 'byte');
}
