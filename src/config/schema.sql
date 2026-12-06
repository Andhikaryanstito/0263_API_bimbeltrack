-- Skema Basis Data PostgreSQL BimbelTrack (5 Tabel Relasional - SRS v1.0)

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    nama_lengkap VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('siswa', 'tentor')),
    refresh_token TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS profil_tentor (
    id SERIAL PRIMARY KEY,
    user_id INT UNIQUE NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    gelar_akademik VARCHAR(50) NOT NULL,
    keahlian_mapel VARCHAR(100) NOT NULL,
    jadwal_ketersediaan TEXT NOT NULL,
    kontak_telepon VARCHAR(20) NOT NULL
);

CREATE TABLE IF NOT EXISTS program_bimbel (
    id SERIAL PRIMARY KEY,
    tentor_id INT NOT NULL REFERENCES profil_tentor(id) ON DELETE RESTRICT,
    nama_program VARCHAR(100) NOT NULL,
    kategori_mapel VARCHAR(50) NOT NULL,
    jenjang_pendidikan VARCHAR(30) NOT NULL,
    deskripsi TEXT,
    jumlah_sesi INT NOT NULL CHECK (jumlah_sesi > 0),
    biaya NUMERIC(10, 2) NOT NULL CHECK (biaya >= 0)
);

CREATE TABLE IF NOT EXISTS jadwal_sesi (
    id SERIAL PRIMARY KEY,
    program_id INT NOT NULL REFERENCES program_bimbel(id) ON DELETE RESTRICT,
    siswa_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    tanggal DATE NOT NULL,
    jam_mulai TIME NOT NULL,
    jam_selesai TIME NOT NULL,
    metode_belajar VARCHAR(20) NOT NULL CHECK (metode_belajar IN ('Tatap Muka', 'Online')),
    status_sesi VARCHAR(20) NOT NULL DEFAULT 'Menunggu'
        CHECK (status_sesi IN ('Menunggu', 'Terjadwal', 'Ditolak', 'Dibatalkan', 'Selesai')),
    CONSTRAINT chk_jadwal_waktu CHECK (jam_selesai > jam_mulai)
);

CREATE TABLE IF NOT EXISTS catatan_evaluasi (
    id SERIAL PRIMARY KEY,
    jadwal_sesi_id INT UNIQUE NOT NULL REFERENCES jadwal_sesi(id) ON DELETE RESTRICT,
    status_kehadiran VARCHAR(15) NOT NULL CHECK (status_kehadiran IN ('Hadir', 'Izin', 'Alpa')),
    nilai_latihan INT,
    catatan_evaluasi TEXT,
    tanggal_evaluasi DATE NOT NULL DEFAULT CURRENT_DATE,
    CONSTRAINT chk_evaluasi_nilai_kehadiran CHECK (
        (status_kehadiran = 'Hadir' AND nilai_latihan BETWEEN 0 AND 100)
        OR (status_kehadiran IN ('Izin', 'Alpa') AND nilai_latihan IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_program_bimbel_tentor_id ON program_bimbel (tentor_id);
CREATE INDEX IF NOT EXISTS idx_jadwal_sesi_program_tanggal ON jadwal_sesi (program_id, tanggal);
CREATE INDEX IF NOT EXISTS idx_jadwal_sesi_siswa_tanggal ON jadwal_sesi (siswa_id, tanggal);
