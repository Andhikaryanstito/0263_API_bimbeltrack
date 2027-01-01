# 0263_API_bimbeltrack

> **Backend REST API untuk BimbelTrack: Sistem Informasi Penjadwalan & Manajemen Sesi Bimbingan Belajar Siswa**  
> Proyek Tugas Akhir Mata Kuliah Pengembangan Aplikasi Mobile (PAM) 2026  
> **NIM:** 20240140263  
> **Akun GitHub:** [@Andhikaryanstito](https://github.com/Andhikaryanstito)  
> **Mobile Repository:** [0263_bimbeltrack](https://github.com/Andhikaryanstito/0263_bimbeltrack)  

---

## :pushpin: Deskripsi Singkat
Repositori ini berisi layanan backend **REST API** yang dibangun menggunakan **Node.js (Express.js)** dengan basis data relasional **PostgreSQL** dan autentikasi **JWT (Access Token & Refresh Token)**. API ini melayani pertukaran data berformat JSON untuk aplikasi Android Jetpack Compose pada dua peran pengguna (**Siswa** dan **Tentor**).

---

## :open_file_folder: Struktur Direktori Dasar

```text
0263_API_bimbeltrack/
├── src/
│   ├── config/        # Koneksi PostgreSQL (db.js), skema (schema.sql), initDb.js & seed.js
│   ├── controllers/   # Logika pemrosesan endpoint CRUDS & Auth JWT
│   ├── middleware/    # Validasi JWT & pembatasan hak akses peran (Siswa/Tentor)
│   ├── routes/        # Definisi rute endpoint REST API
│   └── index.js       # Entry point server Express.js
├── .env.example       # Contoh konfigurasi variabel environment
├── .gitignore
└── package.json
```

---

## :calendar: Progress Mingguan (Weekly Progress)

### :date: Pertemuan 9-10 (16 November 2026 - 26 November 2026)
* **Inisiasi & Setup Lingkungan API** ( `7070676` ): Initial commit repository API, konfigurasi `.gitignore`, `.env.example` (PostgreSQL & JWT), serta inisialisasi dependensi di `package.json`.
* **Kerangka Struktur Folder & Server Dasar** ( `33b0bef` , `3b9655b` , `9ff2862` ): Penataan struktur direktori `src/`, pembuatan entry point server Express dasar (`src/index.js`), serta dokumentasi awal `README.md`.

### :date: Pertemuan 11 (27 November 2026 - 6 Desember 2026)
* **Skema Basis Data & Koneksi PostgreSQL** ( `735ef67` , `626c2e8` , `28fbcb4` , `e010adb` ): Pembuatan dan penyelarasan skema 5 tabel relasional PostgreSQL sesuai ERD pada dokumen SRS v1.0 (`users`, `profil_tentor`, `program_bimbel`, `jadwal_sesi`, `catatan_evaluasi`), perbaikan constraint `CHECK` lintas kolom, penambahan indeks pencarian, serta konfigurasi koneksi pool `src/config/db.js`.
* **Middleware JWT, Autentikasi, dan Profil Tentor** ( `32ab874` , `22e373f` , `76d261e` ): Penambahan middleware verifikasi JWT & pembatasan peran (`authMiddleware.js`), implementasi endpoint `register`, `login`, `refresh`, dan `logout` (`authController.js` & `authRoutes.js`), serta implementasi `GET`/`PUT /api/tentor/profil` (`profilTentorController.js` & `profilTentorRoutes.js`).

### :date: Pertemuan 12 (7 Desember 2026 - 13 Desember 2026)
* **CRUDS Program Bimbel & Proteksi Kepemilikan** ( `9d17f03` ): Implementasi penuh `GET`/`POST`/`PUT`/`DELETE /api/programs` beserta pencarian `?q=`, filter `?mine=true`, pemeriksaan kepemilikan `tentor_id` dari JWT, dan penanganan error `ON DELETE RESTRICT`.
* **Manajemen Jadwal Sesi & Transaksi Anti-Bentrok** ( `e0eb4de` , `08b88dd` ): Implementasi `POST`/`GET`/`PUT` reschedule, `PUT /:id/status` (Setujui/Tolak), serta `PUT /:id/batal` dengan transaksi PostgreSQL, penguncian baris berurutan (Siswa lalu Tentor), validasi bentrok jadwal aktif (WIB), serta pendaftaran rute dan error handler global di `src/index.js`.

### :date: Pertemuan 13 (14 Desember 2026 - 20 Desember 2026)
* **Presensi & Evaluasi Hasil Belajar** ( `72dcbc6` , `35042aa` ): Implementasi `POST`/`PUT`/`GET /api/evaluasi` beserta pencarian `?q=`, validasi aturan nilai latihan (`0–100` saat `Hadir`, `NULL` saat `Izin`/`Alpa`), serta transaksi atomik pencatatan evaluasi dan perubahan status sesi menjadi `Selesai`.

### :date: Pertemuan 14 (21 Desember 2026 - 27 Desember 2026)
* **Endpoint Data Laporan PDF (`GET /api/laporan/siswa` & `GET /api/laporan/tentor`)** ( `b290168` , `454dff6` ): Implementasi penyusunan ringkasan dan riwayat sesi selesai untuk laporan perkembangan belajar Siswa serta rekapitulasi kegiatan mengajar Tentor.
* **Otomatisasi Inisialisasi Database** ( `d66838e` , `b1998e5` , `8157633` ): Penambahan `src/config/initDb.js` (`npm run db:init`) untuk membuat database `bimbeltrack_db` dan menerapkan `schema.sql` secara otomatis, serta penguncian versi dependensi melalui `package-lock.json`.

### :date: Pertemuan 15 (28 Desember 2026 - 3 Januari 2027)
* **Script Seed Data Uji Awal (`npm run db:seed`)** ( `d91d5c4` , `4730b43` ): Penambahan `src/config/seed.js` yang *idempotent* dan transaksional untuk mengisi akun uji dummy Tentor/Siswa, profil tentor, program bimbel, jadwal lintas status (`Selesai`, `Terjadwal`, `Menunggu`), serta contoh catatan evaluasi (`Hadir` bernilai dan `Izin` bernilai `NULL`).
* **Penguatan Validasi Backend & Transaksi Anti-Bentrok (Fase 1)** ( `5824ab8` , `ab90381` , `546a12f` , `f5d59d7` , `b14826c` , `a1e7508` ): Validasi ketat nama, `LOWER(email)`, dan sandi registrasi (tetap mendukung akun seed saat login); validasi profil tentor & penyertaan email; validasi program bimbel & pencarian nama tentor; transaksi `FOR UPDATE` (Siswa lalu Tentor) + pengecekan bentrok saat persetujuan jadwal dan batas pemesanan +90 hari; sanitasi catatan evaluasi; serta penyertaan kode identitas tentor dan email siswa pada endpoint laporan PDF tanpa mengubah skema 5 tabel PostgreSQL.
* **Validasi Durasi, Ketersediaan Tentor, Biaya per Pertemuan & Slot Terisi (Fase 2)** ( `97b02f7` , `b6bc3e5` , `39b9e63` , `e23e205` ): Penambahan validasi durasi **30–180 menit kelipatan 30 menit** dan pengecekan hari/rentang jam **`jadwal_ketersediaan` Tentor** pada booking & reschedule, endpoint baca-saja **`GET /api/jadwal/slot-terisi`** (aman privasi tanpa identitas Siswa lain), batas biaya **minimal Rp 20.000/pertemuan** pada `programController.js`, serta komentar `//` Bahasa Indonesia pada `db.js` dan seluruh file `routes/`.

### :date: Pertemuan 16 (1 Januari 2027 - Finalisasi & Persiapan Presentasi Akhir)
* **Audit Akhir Keselarasan SRS & Perbaikan Validasi** ( `7eae7b2` ): Melakukan pemeriksaan akhir seluruh endpoint REST API terhadap 23 REQ, 22 Activity Diagram, dan 5 tabel PostgreSQL tanpa mengubah struktur skema basis data. Memperbaiki validasi `keahlian_mapel` pada `profilTentorController.js` agar Tentor dapat menyimpan lebih dari satu mata pelajaran sekaligus, menambahkan penanda `has_started` pada `GET /api/jadwal` agar antarmuka patuh penuh pada batas waktu mulai sesi, menyediakan rute khusus `GET /api/programs/me` sesuai Activity Diagram B.2.7, serta menyelaraskan seluruh nomor referensi REQ pada komentar dokumentasi controller dengan SRS v1.0.