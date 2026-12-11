# Rencana perbaikan UI/UX (Dashboard, Tasks & Files, Workspace, AI, tema gelap)

Dasar: audit screenshot demo online di 390px (HP) dan 1280px (laptop), mode terang dan gelap.

## Temuan

| Bagian | Masalah yang terlihat |
|---|---|
| Dashboard | Semua kartu sama berat (Tugas, Jadwal, Ringkasan, IPS), tidak jelas mana yang penting hari ini. Tombol utama "Scan dokumen" mengarah ke fitur AI yang di web tidak jalan penuh. |
| Tasks & Files | Tidak dijelaskan beda Tugas, Agenda, Arsip. "Tambah Item" terlalu umum; jenis baru dipilih di dalam dialog. Di HP tiap baris tinggi sekali karena tombol Edit/Hapus turun ke baris sendiri. Input berkas masih tampilan bawaan browser ("Choose File"). |
| Workspace (Projects) | Judul "Projects Workspace" dan status bahasa Inggris (In Progress, Planning). Kartu besar dengan ruang kosong, kegunaan halaman tidak dijelaskan. |
| AI Chat | Di web pesan tidak bisa dikirim, tetapi halaman, saran prompt, dan pemilih model tetap tampil seperti bisa dipakai. Pemilih model berisi 5 pilihan, 2 di antaranya "belum aktif" / "opsi masa depan". |
| AI Scanner | Mode Offline (lokal) jalan di web. Mode "Gemini Online" tidak. |
| Tema gelap | Jadwal Mingguan: kartu mata kuliah tetap pastel terang, teks putih nyaris tak terbaca. Thesis Tracker: tombol "Workspace Dokumen & Revisi" abu terang. Halaman lain aman. |

## Rencana kerja (urutan)

1. Tema gelap: perbaiki kartu Jadwal Mingguan dan tombol Thesis, cek ulang semua halaman.
2. AI: sesuai pilihan pengguna (lihat keputusan di bawah). Pemilih model disederhanakan: hanya "Otomatis" + model yang aktif; model belum aktif disembunyikan; detail kuota pindah ke Pengaturan.
3. Tasks & Files: keterangan singkat tiap tab, tombol "Tambah" langsung memilih jenis (Tugas / Agenda / Arsip), baris HP ringkas (aksi sejajar judul), input berkas bergaya aplikasi.
4. Workspace: ganti nama jadi "Proyek", status bahasa Indonesia, kartu lebih ringkas, keterangan kegunaan.
5. Dashboard: susun ulang berdasarkan "apa yang harus saya lakukan hari ini".
6. Tes (node --test, oxlint), build demo, uji 360/390/1280 terang+gelap, deploy, commit.

## Kriteria selesai

- Tidak ada teks tak terbaca di mode gelap pada 12 halaman.
- Fitur yang tidak jalan di web tidak tampil seolah-olah jalan.
- Tasks, Arsip, Workspace punya penjelasan 1 kalimat dan aksi tambah yang jelas.
- Baris tugas di HP 390px muat minimal 4 tugas per layar.
- Semua tes lulus, tanpa overflow di 360px.
