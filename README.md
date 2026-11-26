# 0263_API_bimbeltrack

> **Backend REST API untuk BimbelTrack: Sistem Informasi Penjadwalan & Manajemen Sesi Bimbingan Belajar Siswa**  
> Proyek Tugas Akhir Mata Kuliah Pengembangan Aplikasi Mobile (PAM) 2026  
> **NIM:** 20240150263  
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
│   ├── config/        # Konfigurasi koneksi PostgreSQL & skema database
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

### :date: Pertemuan 9-10 (16 November 2026 - 29 November 2026)
* **Inisiasi & Setup Lingkungan API** (`7070676`): Initial commit repository API, konfigurasi `.gitignore`, `.env.example` (PostgreSQL & JWT), serta inisialisasi dependensi di `package.json`.
* **Kerangka Struktur Folder & Server Dasar** (`33b0bef`): Penataan struktur direktori `src/` (`config`, `controllers`, `middleware`, `routes`) dan pembuatan entry point server Express dasar (`src/index.js`).
* **Dokumentasi Awal README** (`3b9655b`): Penambahan dokumentasi deskripsi proyek, struktur folder, dan log progress mingguan.

### :date: Pertemuan 11 (Terjadwal Berikutnya)
* Penyiapan koneksi basis data PostgreSQL, pembuatan 4 tabel relasional utama (`ProgramBimbel`, `ProfilTentor`, `JadwalSesi`, `CatatanEvaluasi`), dan implementasi autentikasi JWT (`Access Token` & `Refresh Token`).