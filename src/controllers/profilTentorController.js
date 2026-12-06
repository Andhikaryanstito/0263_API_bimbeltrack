const pool = require('../config/db');

/**
 * GET /api/tentor/profil
 * Mengambil profil & panduan jadwal ketersediaan milik Tentor yang sedang login (SRS REQ-8 & B.2.3).
 */
async function getProfilTentor(req, res) {
  try {
    const result = await pool.query(
      `SELECT pt.id, pt.user_id, u.nama_lengkap, pt.gelar_akademik,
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
 * Membuat atau memperbarui (upsert) profil_tentor milik akun Tentor yang sedang login (SRS REQ-8 & B.2.4).
 */
async function upsertProfilTentor(req, res) {
  try {
    const { gelar_akademik, keahlian_mapel, jadwal_ketersediaan, kontak_telepon } = req.body;

    if (!gelar_akademik || !keahlian_mapel || !jadwal_ketersediaan || !kontak_telepon) {
      return res.status(400).json({
        status: 'error',
        message: 'Gelar akademik, keahlian mata pelajaran, jadwal ketersediaan, dan kontak telepon wajib diisi.',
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
        gelar_akademik.trim(),
        keahlian_mapel.trim(),
        jadwal_ketersediaan.trim(),
        kontak_telepon.trim(),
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
