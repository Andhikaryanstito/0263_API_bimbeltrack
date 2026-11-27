-- Skema Basis Data PostgreSQL BimbelTrack (5 Tabel Relasional)

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    nama_lengkap VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('siswa', 'tentor')),
    refresh_token TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS profil_tentor (
    id SERIAL PRIMARY KEY,
    user_id INT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gelar_akademik VARCHAR(50) NOT NULL,
    keahlian_mapel VARCHAR(100) NOT NULL,
    jadwal_ketersediaan TEXT NOT NULL,
    kontak_telepon VARCHAR(20) NOT NULL
);

CREATE TABLE IF NOT EXISTS program_bimbel (
    id SERIAL PRIMARY KEY,
    tentor_id INT NOT NULL REFERENCES profil_tentor(id) ON DELETE CASCADE,
    nama_program VARCHAR(100) NOT NULL,
    kategori_mapel VARCHAR(50) NOT NULL,
    jenjang_pendidikan VARCHAR(30) NOT NULL,
    deskripsi TEXT,
    jumlah_sesi INT NOT NULL CHECK (jumlah_sesi > 0),
    biaya NUMERIC(10, 2) NOT NULL CHECK (biaya >= 0)
);

CREATE TABLE IF NOT EXISTS jadwal_sesi (
    id SERIAL PRIMARY KEY,
    program_id INT NOT NULL REFERENCES program_bimbel(id) ON DELETE CASCADE,
    tentor_id INT NOT NULL REFERENCES profil_tentor(id) ON DELETE CASCADE,
    siswa_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tanggal DATE NOT NULL,
    jam_mulai TIME NOT NULL,
    jam_selesai TIME NOT NULL,
    metode_belajar VARCHAR(20) NOT NULL CHECK (metode_belajar IN ('Tatap Muka', 'Online')),
    status_sesi VARCHAR(20) NOT NULL DEFAULT 'Menunggu' CHECK (status_sesi IN ('Menunggu', 'Terjadwal', 'Selesai', 'Dibatalkan'))
);

CREATE TABLE IF NOT EXISTS catatan_evaluasi (
    id SERIAL PRIMARY KEY,
    jadwal_sesi_id INT UNIQUE NOT NULL REFERENCES jadwal_sesi(id) ON DELETE CASCADE,
    siswa_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tentor_id INT NOT NULL REFERENCES profil_tentor(id) ON DELETE CASCADE,
    status_kehadiran VARCHAR(15) NOT NULL CHECK (status_kehadiran IN ('Hadir', 'Izin', 'Alpa')),
    nilai_latihan INT NOT NULL CHECK (nilai_latihan >= 0 AND nilai_latihan <= 100),
    catatan_evaluasi TEXT,
    tanggal_evaluasi DATE NOT NULL DEFAULT CURRENT_DATE
);