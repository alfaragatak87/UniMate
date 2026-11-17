# DESIGN.md: arah desain UniMate

Sumber keputusan tampilan. Setiap halaman baru atau perubahan UI harus mengikuti dokumen ini dan, bila menyimpang, mengubah dokumen ini dulu (disetujui pemilik). Disusun dengan skill ui-ux-pro-max dan aturan anti-slop (R-31: tiap keputusan punya alasan satu baris).

## Design Read
Aplikasi harian mahasiswa Indonesia di laptop (Electron) dan HP (PWA), dibuka cepat di sela kuliah. Gaya: tenang dan fungsional, "kertas catatan kuliah". Dial: ENERGY 2, RHYTHM 2, MOTION 1.
Pertanyaan yang harus terjawab di layar pertama: "kelas apa sekarang atau berikutnya, tugas apa yang hampir lewat?"

## Warna (satu aksi, satu sinyal)
| Peran | Token | Alasan |
|---|---|---|
| Aksi, tautan, tab aktif | `--primary-fg` (teks), `--primary-bg` (tint), `--primary-solid` (isian tombol, teks putih) | Ungu merek tunggal di shell dan Dashboard (nilai di `src/brand-scope.css`, lihat bagian Identitas ungu); halaman lain masih biru sampai Fase 2 |
| Perhatian (tenggat hari ini, belum lengkap) | `--warning-fg` di atas `--warning-bg` | Amber hanya untuk "perlu perhatian" |
| Bahaya (terlambat) | `--danger-fg` di atas `--danger-bg` | Merah hanya untuk terlambat/galat |
| Sukses (selesai, libur) | `--success-fg` di atas `--success-bg` | Hijau hanya untuk selesai |
| Teks sekunder | `--text-muted` | 6,92:1 setelah dikoreksi di theme-tokens.css (sebelumnya 4,34:1) |

Aturan: TEKS selalu memakai token `-fg`, bukan `--primary-color`, `--warning`, atau `--danger` (hanya untuk isian). Status tidak pernah hanya warna: selalu ada teks ("Terlambat", "Lengkapi", "Profil 5 dari 8 terisi") atau bentuk (tanda "!" pada penanda saat sidebar dilipat dan di bilah bawah HP). Tanpa gradasi dan tanpa glow; logo (aset merek) tidak diubah. Aksen per modul di `theme-tokens.css` ditunda ke Fase 2 per halaman.

## Identitas ungu (shell dan Dashboard), disetujui 17 Nov 2026
Keputusan pemilik: ungu = identitas dan aksi utama; biru dan teal = pendukung; semua warna solid, tanpa gradasi.
- **Lingkup:** token `--v-*` didefinisikan di `src/brand-scope.css` dan token lama diikat ulang hanya di dalam `.sidebar`, `.top-header`, `.dash`, `.ai-chat-widget`, `.more-list`. `:root` tidak diubah, jadi halaman lain tidak berubah. Latar lavender hanya saat `.dash` tampil (`.app-layout:has(.dash)`). Memperluas lingkup ke halaman lain = Fase 2, per halaman.
- **Tiga tingkat permukaan** menggantikan bayangan: latar, kartu, tint (banner/hero). Terang `#F6F4FD` / `#FFFFFF` / `#EDE8FB`; gelap `#0D1024` / `#151936` / `#1D2150`; sidebar gelap `#0A0C1E`.
- **Item sidebar aktif (desktop):** pil `--v-solid` berteks putih. Di HP bilah bawah tetap tint.
- **Penanda judul panel:** ungu = akademik, biru = waktu (Jadwal), teal = tugas. Hanya tiga warna; merah, kuning, hijau tetap khusus status.
- **Garis bergelombang** (`src/assets/art/lines-*.svg`, dibuat sendiri, satu warna): topeng CSS `mask-image` pada `::before`/`::after`, warna `--v-art` dengan opasitas 14% (terang) dan 18% (gelap; 28% gagal kontras). Hanya empat tempat: sisi kiri header, dasar sidebar (tinggi jendela >= 760px, tidak dilipat), sisi kanan kartu fokus, dan sudut panel yang sedang kosong. Tanpa garis pada panel berisi data, dimatikan di `forced-colors`, `pointer-events: none`.
- **Animasi (CSS murni, sekali jalan, tanpa looping):** garis tengah ikon Scan dokumen menyapu saat hover/fokus; dua centang ikon di keadaan kosong Tugas tergambar saat tampil. Hormati `prefers-reduced-motion` lewat aturan global di `theme-tokens.css`.
- **Validasi Electron (17 Nov 2026):** `forced-colors` mematikan semua garis (termasuk garis sidebar) dan memberi item sidebar aktif garis tepi `Highlight`; titik penanda "Lengkapi" memakai `--flag-tone` (bukan `currentColor`) supaya "!" tetap terlihat saat sidebar dilipat dan di bilah bawah HP; label "Jadwal Kuliah" tidak lagi terpotong saat penanda "Lengkapi" tampil di sidebar lebar.
- **Revisi visual mendekati gambar referensi (17 Nov 2026, atas permintaan pemilik):** garis tipis lama diganti enam pita garis berpilin (`src/assets/art/ribbon-*.svg`, dibuat `scripts/gen-ribbons.mjs`): header, dasar sidebar, banner, dan tiga sudut panel kosong. Dua tingkat opasitas: `--v-art-strong` hanya di zona tanpa teks, `--v-art-opacity` (samar) bila teks bisa melintas. Keputusan "tanpa ilustrasi laptop/buku" dicabut pemilik: ilustrasi laptop dan buku dibuat sendiri (`src/components/StudyIllustration.jsx`, bidang solid, warna dari `--ill-*`), tampil di kanan kartu fokus bila kartu >= 48rem. Bayangan lembut ungu (`--v-shadow-card`, `--v-shadow-solid`) pada panel, tombol utama, pil sidebar, dan kapsul header; ini mengganti aturan "satu-satunya bayangan" untuk Dashboard dan shell. Ikon bergerak saat hover (chevron, plus). HP (<= 40rem): jarak dan huruf lebih padat, dua tombol aksi sebaris, grafik lebih pendek, dan panel tugas menampilkan 3 tugas teratas (terlambat lebih dulu; daftar lengkap lewat "Semua tugas").
- **Dashboard satu layar (opsi B, disetujui pemilik 17 Nov 2026):** banner pendek (hitung mundur sebagai kapsul di samping keterangan, tombol sebaris dengan jam dan ruang), lalu tiga kolom mulai lebar konten 60rem: Tugas | Jadwal hari ini + Mata kuliah | Ringkasan + grafik IPS mini. Antara 40 dan 60rem dua kolom, di bawah 40rem satu kolom. Dashboard menampilkan maksimal 4 tugas (3 di HP) dan 3 mata kuliah; sisanya disebut jumlahnya dan dibuka lewat tautan. Grafik IPS tanpa sumbu Y (nilai tertulis di titik). Judul panel selalu satu baris. Hasil ukur di Electron: muat tanpa gulir di 1440x900, 1366x768, dan 1200x800 dengan sidebar dilipat; 1366x728 lewat 42px; 1200x800 dengan sidebar terbuka tampil dua kolom dan perlu gulir.
- **Kontras dijaga tes:** `tests/theme-contrast.test.mjs` (teks 4,5:1, komponen 3:1, teks di atas garis, tanpa `gradient(`).
- **Belum diselaraskan:** gradasi lama di halaman lain (index.css, DataAnalytics, dst.) dan biru yang ditulis langsung di halaman lain.

## Tipografi
Plus Jakarta Sans variabel (bobot 200-800), dihost sendiri di `public/fonts/` (lisensi OFL ikut disimpan), tanpa permintaan ke Google. Alasan: angka tabular rata (`font-variant-numeric: tabular-nums`) untuk IPK, jam, SKS; ramah dan terbaca di 12 sampai 14 px.
Skala: 12 / 14 / 15 / 16 / 20 / 28; angka IPK memakai `clamp`. Label: kalimat biasa, bukan huruf kapital berjarak lebar. Isi kosong: "Belum ada", bukan tanda "—".

## Bentuk dan gerak
Radius 12 px kartu, 10 px kontrol navigasi, 8 px tombol, 6 px penanda status (bukan pil). Permukaan solid (`--surface-solid`), tanpa kaca buram. Satu-satunya bayangan: tombol AI melayang; menu profil hanya bergaris tepi. Transisi 150 ms hanya untuk hover dan fokus; tidak ada gerak yang berjalan terus. Hormati `prefers-reduced-motion`.

## Pola komponen
- **Sidebar:** tiga kelompok (Kuliah, Ruang kerja, Asisten), label kalimat biasa; aktif = bilah kiri + tint + bobot tebal; mode dilipat = ikon + tooltip yang juga muncul saat fokus keyboard (Escape menutup); daftar menu bisa digulir.
- **Bilah bawah HP:** 4 tab berlabel (Dashboard, Jadwal, Semesters, Tasks) + Lainnya (lembar bawah). Semua tab >= 44 px tinggi dan muat di 320 px. Tombol AI melayang disembunyikan di HP (AI Chat ada di Lainnya).
- **Header:** tanggal (tombol ke Agenda Kalender) dan jam tanpa detik, tema, profil. Di bawah 1000 px tanggal pindah ke sapaan Dashboard.
- **Dashboard:** satu kartu fokus untuk kelas sekarang/berikutnya (semua keadaan di `src/utils/dashboardFocus.js`), lalu tugas dan jadwal, lalu ringkasan akademik. Tidak ada angka yang tidak berasal dari data nyata.

## Larangan (ringkasan anti-slop)
Gradasi biru-ungu, glow, glass blur, kartu fitur identik, badge kapsul "AI", emoji sebagai ikon, em dash di teks UI, angka atau testimoni karangan, tombol tanpa tujuan, `outline: none` tanpa pengganti, warna sebagai satu-satunya penanda status, hover pada elemen yang bukan tautan.

## Keadaan wajib
Setiap daftar atau panel punya keadaan kosong (penyebab + satu aksi), memuat, dan galat. Pengguna baru tanpa data melihat ajakan awal, bukan panel kosong berderet.

## Belum diselaraskan (Fase berikutnya)
Jadwal Kuliah (warna pelangi, emoji, asumsi "SIAKAD"), Semesters (IPS tanpa format 2 desimal, bingkai warna), Tasks, Workspace, Thesis, Analytics, Sinkronisasi, AI Chat, AI Scanner. Tiap halaman: rencana dulu, persetujuan, lalu Delivery Gate.
Juga tercatat: mode widget desktop (kaca buram, huruf kapital berjarak lebar), lencana kapsul gradasi "AI Scanner" (`.ai-scanner-badge-pill`), nama menu campur bahasa (Semesters, Tasks & Files, Workspace, Device Sync, Settings; mengubahnya menyentuh navigasi, butuh persetujuan), singkatan "j"/"m" pada hitung mundur (`formatCountdown`), dan CSS lama yang yatim di `index.css` (`.glass-header`, `.clock-separator`, `.clock-time-display`, `.icon-wrapper`).

## Catatan penyempurnaan berikutnya (dicatat 17 Nov 2026, belum dikerjakan)
- Dashboard: tes penjaga untuk susunan tiga kolom dan batas daftar; pertimbangkan ukuran jendela awal Electron (sekarang 1200x800, membuat dashboard dua kolom bila sidebar terbuka; mengubahnya menyentuh `electron/main.cjs`).
- Uji yang belum: pembaca layar (NVDA/Narrator), aplikasi hasil installer NSIS (`file://`), PWA offline di peramban nyata.
- Fase 2 per halaman (rencana, persetujuan, lalu kerjakan): Jadwal Kuliah, Semesters, Tasks, Workspace, Data Analytics, Thesis, Device Sync, AI Chat, AI Scanner. Selaraskan konten dengan shell ungu, buang 16 gradasi lama, ganti biru tertulis langsung (termasuk `ConfirmDialog` `#3b82f6`).
- Keputusan pemilik: nama menu campur bahasa (Semesters, Tasks & Files, Workspace, Device Sync, Settings).
- Teknis tertunda: RAG dua lapis (D1), UX AI Chat dan AI Scanner serta memecah `AIScanner.jsx` (D3), keputusan tiga kunci NVIDIA, peringatan build `INEFFECTIVE_DYNAMIC_IMPORT` pada `offlineScanner`.

## Gerbang pengiriman (setiap perubahan UI)
Kontras dihitung; keyboard penuh; tema terang dan gelap; 320, 375, 768, 1024, 1440 px tanpa gulir samping; `localStorage` kosong; `node --test tests/` dan lint hijau dengan angka nyata.
