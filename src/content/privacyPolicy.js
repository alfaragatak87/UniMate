/*
 * Isi kebijakan privasi UniMate (versi di PRIVACY_POLICY_VERSION, src/services/privacyConsent.js).
 * Disusun dari perilaku aplikasi saat ini. Bila perilaku berubah (koneksi baru, data baru yang dikirim),
 * perbarui teks ini dan naikkan PRIVACY_POLICY_VERSION agar pengguna diminta menyetujui ulang.
 */
export const PRIVACY_POLICY_TITLE = 'Kebijakan Privasi dan Persetujuan UniMate';

export const PRIVACY_POLICY_INTRO = 'Baca ringkasan ini sebelum memakai UniMate. Dengan menyetujuinya, kamu juga memberi izin umum untuk fitur AI seperti dijelaskan di bagian 4, sehingga UniMate tidak menanyakan izin umum itu lagi.';

export const PRIVACY_POLICY_SECTIONS = Object.freeze([
  Object.freeze({
    id: 'data-lokal',
    title: '1. Data akademikmu tersimpan di perangkat ini',
    paragraphs: [
      'UniMate tidak memakai akun dan tidak punya server sendiri untuk menyimpan datamu. Profil, jadwal, tugas, proyek, semester, nilai, kanban skripsi, riwayat AI Chat, dan berkas yang kamu unggah disimpan di penyimpanan aplikasi pada perangkat ini (localStorage dan IndexedDB).',
    ],
    items: [
      'Data akademik seperti NIM, KHS, nilai, dan jadwal adalah data pribadi. UniMate memperlakukannya demikian.',
      'UniMate tidak memasang telemetri atau analitik pelacakan pemakaian.',
      'Berkas Word, Excel, dan PowerPoint: bila kamu memilih "Buka di aplikasi Office" (hanya di aplikasi desktop), UniMate menulis salinan sementara berkas itu tanpa enkripsi di folder khusus UniMate di komputermu. Salinan dihapus saat sesi ditutup atau UniMate keluar. Selama aplikasi Office masih memegang berkas itu, Windows menolak penghapusan: UniMate mencoba lagi berkala, dan sisanya dihapus saat UniMate dibuka lagi. Berkas asli di UniMate tidak pernah diubah, dan hasil editmu hanya disimpan sebagai versi baru bila kamu memilihnya.',
      'Menghapus data aplikasi atau mencopot UniMate menghapus data ini. Buat cadangan lewat Pengaturan, Data dan Cadangan, bila kamu ingin menyimpannya.',
    ],
  }),
  Object.freeze({
    id: 'baca-dokumen',
    title: '2. Membaca dokumen dilakukan di perangkat',
    paragraphs: [
      'Pembacaan PDF dan gambar (OCR) di AI Scanner dan lampiran AI Chat berjalan offline di perangkatmu memakai pdfjs-dist dan tesseract.js. Berkas asli dan teks hasil bacanya tidak keluar dari perangkat kecuali kamu memakai fitur AI seperti di bagian 4.',
    ],
    items: [],
  }),
  Object.freeze({
    id: 'kunci-api',
    title: '3. Kunci API',
    paragraphs: [
      'Kunci API yang kamu masukkan disimpan terenkripsi oleh sistem (SafeStorage Electron) dan tidak pernah ditampilkan kembali. Kunci dipakai hanya untuk memanggil penyedia AI yang kamu pilih, dan tidak ikut dalam cadangan data.',
    ],
    items: [],
  }),
  Object.freeze({
    id: 'ai',
    title: '4. Penggunaan AI dan izinmu',
    paragraphs: [
      'Fitur AI (AI Chat, AI Scanner online, dan Analitik Nilai dengan AI) hanya tersedia di aplikasi desktop dan hanya berjalan saat kamu menekan tombol kirim atau analisis. Tidak ada pengiriman otomatis di latar belakang.',
      'Saat kamu memakainya, UniMate mengirim permintaan lewat layanan lokal aplikasi ke penyedia yang kamu pilih (saat ini Google Gemini atau NVIDIA NIM) memakai kunci API milikmu. Penyedia memiliki kebijakan data sendiri, dan layanan gratis dapat memperlakukan data berbeda dari layanan berbayar, termasuk kemungkinan dipakai untuk meningkatkan layanan mereka. Baca kebijakan penyedia sebelum mengirim data yang sensitif.',
    ],
    items: [
      'AI Chat mengirim pesanmu, hingga 12 pesan terakhir dari percakapan itu sebagai konteks, dan teks lampiran yang kamu izinkan.',
      'AI Scanner online mengirim dokumen atau teks dokumen yang kamu pilih untuk dipindai.',
      'Analitik Nilai dengan AI mengirim data tabel nilai yang sedang dianalisis.',
      'Izin umum: dengan menyetujui kebijakan ini, kamu mengizinkan UniMate memakai fitur AI di atas. Persetujuan Free Tier yang sebelumnya diminta tiap sesi tidak ditanyakan lagi.',
      'Izin per dokumen tetap berlaku: karena data akademik bersifat pribadi, UniMate tetap meminta centang untuk setiap berkas lampiran di AI Chat dan setiap dokumen di AI Scanner. Tanpa centang itu, isi berkas tidak dikirim.',
      'Kamu dapat mencabut izin kapan saja di Pengaturan, Privasi. Mencabutnya mengunci UniMate sampai kamu menyetujui kebijakan ini lagi.',
    ],
  }),
  Object.freeze({
    id: 'koneksi-lain',
    title: '5. Koneksi lain ke luar perangkat',
    paragraphs: [
      'Selain AI, UniMate melakukan sambungan berikut. Tidak ada data akademikmu di dalamnya, kecuali yang kamu kirim sendiri ke perangkat lain pada Sinkronisasi.',
    ],
    items: [
      'Daftar repositori GitHub: bila kamu mengisi username GitHub, UniMate meminta daftar repositori publik ke api.github.com. Hanya username publik yang dikirim.',
      'Sinkronisasi antar perangkat: halaman Sinkronisasi memakai PeerJS, yang memakai server perantara untuk mempertemukan dua perangkat. Halaman ini hanya aktif saat kamu membukanya.',
    ],
  }),
  Object.freeze({
    id: 'kendali',
    title: '6. Kendalimu dan perubahan kebijakan',
    paragraphs: [
      'Kamu dapat membaca kebijakan ini lagi dan mencabut persetujuan kapan saja di Pengaturan, Privasi. Bila kebijakan berubah dalam hal yang memengaruhi datamu, UniMate akan meminta persetujuan ulang pada pembukaan berikutnya.',
    ],
    items: [],
  }),
]);
