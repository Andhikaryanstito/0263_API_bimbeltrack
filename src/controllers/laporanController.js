const pool = require('../config/db');

/**
 * GET /api/laporan/siswa
 * Mengambil ringkasan dan riwayat perkembangan belajar milik Siswa yang sedang login
 * untuk disusun menjadi berkas PDF lokal pada perangkat Android (SRS REQ-19).
 */
async function getLaporanSiswa(req, res) {
  try {
    const siswaRes = await pool.query(
      'SELECT id, nama_lengkap, email FROM users WHERE id = $1',
      [req.user.id]
    );

    if (siswaRes.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Data akun Siswa tidak ditemukan.',
      });
    }

    const itemsRes = await pool.query(
      `SELECT js.id AS jadwal_sesi_id,
              to_char(js.tanggal, 'YYYY-MM-DD') AS tanggal,
              to_char(js.jam_mulai, 'HH24:MI') AS jam_mulai,
              to_char(js.jam_selesai, 'HH24:MI') AS jam_selesai,
              js.metode_belajar,
              js.status_sesi,
              pb.nama_program,
              pb.kategori_mapel,
              pb.tentor_id,
              u_tentor.nama_lengkap AS nama_tentor,
              pt.gelar_akademik,
              pt.keahlian_mapel,
              ce.status_kehadiran,
              ce.nilai_latihan,
              ce.catatan_evaluasi,
              to_char(ce.tanggal_evaluasi, 'YYYY-MM-DD') AS tanggal_evaluasi
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       JOIN profil_tentor pt ON pt.id = pb.tentor_id
       JOIN users u_tentor ON u_tentor.id = pt.user_id
       LEFT JOIN catatan_evaluasi ce ON ce.jadwal_sesi_id = js.id
       WHERE js.siswa_id = $1
         AND js.status_sesi = 'Selesai'
       ORDER BY js.tanggal DESC, js.jam_mulai DESC`,
      [req.user.id]
    );

    const riwayat = itemsRes.rows;
    const totalHadir = riwayat.filter((r) => r.status_kehadiran === 'Hadir').length;
    const totalIzin = riwayat.filter((r) => r.status_kehadiran === 'Izin').length;
    const totalAlpa = riwayat.filter((r) => r.status_kehadiran === 'Alpa').length;
    const nilaiList = riwayat
      .filter((r) => r.status_kehadiran === 'Hadir' && r.nilai_latihan !== null)
      .map((r) => Number(r.nilai_latihan));
    const rataRataNilai =
      nilaiList.length > 0
        ? Number((nilaiList.reduce((acc, n) => acc + n, 0) / nilaiList.length).toFixed(2))
        : null;

    return res.status(200).json({
      status: 'success',
      data: {
        siswa: siswaRes.rows[0],
        ringkasan: {
          total_sesi_selesai: riwayat.length,
          total_hadir: totalHadir,
          total_izin: totalIzin,
          total_alpa: totalAlpa,
          rata_rata_nilai: rataRataNilai,
        },
        riwayat,
      },
    });
  } catch (err) {
    console.error('Error getLaporanSiswa:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat menyusun data laporan Siswa.',
    });
  }
}

/**
 * GET /api/laporan/tentor
 * Mengambil rekapitulasi kegiatan mengajar pada sesi yang diampu Tentor yang sedang login
 * untuk disusun menjadi berkas PDF lokal pada perangkat Android (SRS REQ-20).
 */
async function getLaporanTentor(req, res) {
  try {
    const profilRes = await pool.query(
      `SELECT pt.id, pt.user_id, u.nama_lengkap, u.email,
              pt.gelar_akademik, pt.keahlian_mapel, pt.kontak_telepon
       FROM profil_tentor pt
       JOIN users u ON u.id = pt.user_id
       WHERE pt.user_id = $1`,
      [req.user.id]
    );

    if (profilRes.rows.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Profil tentor belum dilengkapi sehingga laporan mengajar belum tersedia.',
      });
    }

    const tentor = profilRes.rows[0];

    const programCountRes = await pool.query(
      'SELECT COUNT(*)::int AS total_program FROM program_bimbel WHERE tentor_id = $1',
      [tentor.id]
    );

    const itemsRes = await pool.query(
      `SELECT js.id AS jadwal_sesi_id,
              to_char(js.tanggal, 'YYYY-MM-DD') AS tanggal,
              to_char(js.jam_mulai, 'HH24:MI') AS jam_mulai,
              to_char(js.jam_selesai, 'HH24:MI') AS jam_selesai,
              js.metode_belajar,
              js.status_sesi,
              pb.nama_program,
              pb.kategori_mapel,
              u_siswa.id AS siswa_id,
              u_siswa.nama_lengkap AS nama_siswa,
              u_siswa.email AS email_siswa,
              ce.status_kehadiran,
              ce.nilai_latihan,
              ce.catatan_evaluasi
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       JOIN users u_siswa ON u_siswa.id = js.siswa_id
       LEFT JOIN catatan_evaluasi ce ON ce.jadwal_sesi_id = js.id
       WHERE pb.tentor_id = $1
         AND js.status_sesi = 'Selesai'
       ORDER BY js.tanggal DESC, js.jam_mulai DESC`,
      [tentor.id]
    );

    const riwayat = itemsRes.rows;
    const uniqueSiswaIds = new Set(riwayat.map((r) => r.siswa_id));

    return res.status(200).json({
      status: 'success',
      data: {
        tentor,
        ringkasan: {
          total_program: programCountRes.rows[0].total_program,
          total_sesi_terlaksana: riwayat.length,
          total_siswa_unik: uniqueSiswaIds.size,
        },
        riwayat,
      },
    });
  } catch (err) {
    console.error('Error getLaporanTentor:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat menyusun data laporan Tentor.',
    });
  }
}

module.exports = {
  getLaporanSiswa,
  getLaporanTentor,
};
