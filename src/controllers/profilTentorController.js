const pool = require('../config/db');

const GELAR_REGEX = /^[A-Za-z., ]+$/;
const TELEPON_REGEX = /^(08|62)[0-9]{8,13}$/;
const SUBJECT_REGEX = /^[A-Za-z.,&/ -]+$/;
const VALID_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const TIME_PAIR_REGEX = /(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/;

function parseMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

// Helper validasi ketat seluruh kolom profil tentor sebelum disimpan ke PostgreSQL
function validateProfilInput(gelar_akademik, keahlian_mapel, jadwal_ketersediaan, kontak_telepon) {
  if (!gelar_akademik || !keahlian_mapel || !jadwal_ketersediaan || !kontak_telepon) {
    return 'Gelar akademik, keahlian mata pelajaran, jadwal ketersediaan, dan kontak telepon wajib diisi.';
  }

  const gelar = String(gelar_akademik).trim();
  if (gelar.length < 2 || gelar.length > 40 || gelar.includes('..') || !GELAR_REGEX.test(gelar)) {
    return 'Gelar akademik hanya boleh berisi huruf, titik, koma, dan spasi (2-40 karakter).';
  }
  if ((gelar.match(/[A-Za-z]/g) || []).length < 2) {
    return 'Gelar akademik wajib mengandung huruf.';
  }

  const keahlian = String(keahlian_mapel).trim();
  if (keahlian.length < 3 || keahlian.length > 100 || !SUBJECT_REGEX.test(keahlian)) {
    return 'Keahlian mata pelajaran tidak valid (3-100 karakter, tanpa angka/emoji/simbol ilegal).';
  }
  const mapelList = keahlian
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (mapelList.length < 1 || mapelList.length > 5) {
    return 'Pilih minimal 1 dan maksimal 5 keahlian mata pelajaran.';
  }

  const jadwal = String(jadwal_ketersediaan).trim();
  if (jadwal.length < 5 || jadwal.length > 250 || /[<>#$%;]/.test(jadwal)) {
    return 'Format jadwal ketersediaan tidak valid.';
  }
  const hasValidDay = VALID_DAYS.some((d) => jadwal.toLowerCase().includes(d.toLowerCase()));
  if (!hasValidDay) {
    return 'Jadwal ketersediaan wajib mencantumkan minimal 1 hari (Senin-Minggu).';
  }
  const timeMatch = jadwal.replace(/\./g, ':').match(TIME_PAIR_REGEX);
  if (timeMatch) {
    const startMin = parseMinutes(timeMatch[1]);
    const endMin = parseMinutes(timeMatch[2]);
    if (startMin === null || endMin === null || endMin - startMin < 60) {
      return 'Jam selesai ketersediaan harus lebih besar dari jam mulai minimal 1 jam.';
    }
  } else {
    return 'Jadwal ketersediaan wajib mencantumkan rentang jam mulai dan selesai (HH:MM - HH:MM).';
  }

  const telepon = String(kontak_telepon).trim();
  if (!TELEPON_REGEX.test(telepon)) {
    return 'Nomor telepon/WA harus berupa 10-15 digit angka dan diawali 08 atau 62.';
  }

  return null;
}

/**
 * GET /api/tentor/profil
 * Mengambil profil & panduan jadwal ketersediaan milik Tentor yang sedang login (SRS REQ-9 & B.2.4).
 */
async function getProfilTentor(req, res) {
  try {
    const result = await pool.query(
      `SELECT pt.id, pt.user_id, u.nama_lengkap, u.email, pt.gelar_akademik,
              pt.keahlian_mapel, pt.jadwal_ketersediaan, pt.kontak_telepon
       FROM profil_tentor pt
       JOIN users u ON u.id = pt.user_id
       WHERE pt.user_id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(200).json({
        status: 'success',
        message: 'Profil tentor belum dilengkapi.',
        data: null,
      });
    }

    return res.status(200).json({
      status: 'success',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Error getProfilTentor:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memuat profil tentor.',
    });
  }
}

/**
 * PUT /api/tentor/profil
 * Membuat atau memperbarui (upsert) profil_tentor milik akun Tentor yang sedang login (SRS REQ-9 & B.2.5).
 */
async function upsertProfilTentor(req, res) {
  try {
    const { gelar_akademik, keahlian_mapel, jadwal_ketersediaan, kontak_telepon } = req.body;

    const validationError = validateProfilInput(
      gelar_akademik,
      keahlian_mapel,
      jadwal_ketersediaan,
      kontak_telepon
    );
    if (validationError) {
      return res.status(400).json({
        status: 'error',
        message: validationError,
      });
    }

    const result = await pool.query(
      `INSERT INTO profil_tentor (user_id, gelar_akademik, keahlian_mapel, jadwal_ketersediaan, kontak_telepon)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE
       SET gelar_akademik = EXCLUDED.gelar_akademik,
           keahlian_mapel = EXCLUDED.keahlian_mapel,
           jadwal_ketersediaan = EXCLUDED.jadwal_ketersediaan,
           kontak_telepon = EXCLUDED.kontak_telepon
       RETURNING id, user_id, gelar_akademik, keahlian_mapel, jadwal_ketersediaan, kontak_telepon`,
      [
        req.user.id,
        String(gelar_akademik).trim(),
        String(keahlian_mapel).trim(),
        String(jadwal_ketersediaan).trim(),
        String(kontak_telepon).trim(),
      ]
    );

    return res.status(200).json({
      status: 'success',
      message: 'Profil tentor berhasil disimpan.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Error upsertProfilTentor:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat menyimpan profil tentor.',
    });
  }
}

module.exports = {
  getProfilTentor,
  upsertProfilTentor,
};
