// Ilustrasi dekoratif kartu fokus Dashboard: laptop terbuka dan tumpukan buku (dibuat sendiri untuk UniMate,
// bukan aset pihak ketiga). Gaya 3D sederhana dari bidang-bidang warna solid (tanpa gradient). Warna diambil dari
// variabel --ill-* di dashboard.css, jadi otomatis mengikuti tema terang dan gelap.
// Tersembunyi dari pembaca layar karena tidak membawa informasi.
export default function StudyIllustration({ className }) {
  return (
    <svg className={className} viewBox="0 0 400 240" aria-hidden="true" focusable="false">
      {/* bayangan di bawah benda */}
      <ellipse cx="220" cy="226" rx="178" ry="10" fill="var(--ill-shadow)" />

      {/* buku bawah: sampul atas, halaman depan, punggung */}
      <polygon points="36,190 138,175 182,189 80,205" fill="var(--ill-book-top)" />
      <polygon points="80,205 182,189 182,212 80,228" fill="var(--ill-pages)" />
      <polygon points="36,190 80,205 80,228 36,213" fill="var(--ill-book-side)" />
      <path d="M86 211L177 197M86 217L177 203M86 222L177 208" stroke="var(--ill-page-line)" strokeWidth="1.2" />
      {/* buku atas, sedikit diputar */}
      <polygon points="48,165 146,154 186,167 88,179" fill="var(--ill-book2-top)" />
      <polygon points="88,179 186,167 186,188 88,200" fill="var(--ill-pages)" />
      <polygon points="48,165 88,179 88,200 48,186" fill="var(--ill-book2-side)" />
      <path d="M93 185L181 174M93 191L181 180" stroke="var(--ill-page-line)" strokeWidth="1.2" />
      <polygon points="118,158 127,157 131,176 122,177" fill="var(--ill-bookmark)" />

      {/* layar: tebal sisi kanan, bezel, tampilan */}
      <polygon points="360,172 367,175 391,33 384,30" fill="var(--ill-edge)" />
      <polygon points="172,196 360,172 384,30 200,58" fill="var(--ill-bezel)" />
      <polygon points="183,186 351,165 372,42 208,67" fill="var(--ill-screen)" />
      {/* isi layar: bukit, garis grafik, dua baris teks semu */}
      <path d="M186 168C220 140 252 156 282 128C306 106 334 116 362 82L351 165L183 186Z" fill="var(--ill-screen-wave)" />
      <path d="M192 146C224 118 256 134 286 106C310 86 336 92 364 62" fill="none" stroke="var(--ill-screen-line)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M215 80L262 74M213 90L244 86" stroke="var(--ill-screen-line)" strokeWidth="3" strokeLinecap="round" opacity="0.7" />

      {/* alas: sisi depan, permukaan, papan ketik, panel sentuh */}
      <polygon points="204,218 396,192 396,200 204,226" fill="var(--ill-edge-dark)" />
      <polygon points="166,198 204,218 204,226 166,206" fill="var(--ill-edge)" />
      <polygon points="166,198 362,172 396,192 204,218" fill="var(--ill-body)" />
      <polygon points="196,197 340,178 368,190 226,209" fill="var(--ill-keys)" />
      <path d="M205 200L348 181M214 204L357 185" stroke="var(--ill-key-line)" strokeWidth="1.2" />
      <polygon points="268,212 304,207 314,212 278,217" fill="var(--ill-keys)" />
    </svg>
  );
}
