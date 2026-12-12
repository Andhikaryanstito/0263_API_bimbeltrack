const pool = require('../config/db');

async function getProfilTentorIdByUserId(userId) {
  const result = await pool.query('SELECT id FROM profil_tentor WHERE user_id = $1', [userId]);
  return result.rows.length > 0 ? result.rows[0].id : null;
}

/**
 * GET /api/programs
 * Menampilkan katalog program bimbel + profil Tentor, mendukung pencarian ?q= (SRS REQ-9 & REQ-10)
 * serta filter ?mine=true khusus Tentor untuk daftar program miliknya sendiri (SRS REQ-7).
 */
async function getPrograms(req, res) {
  try {
    const { q, mine } = req.query;
    const conditions = [];
    const params = [];

    if (q && q.trim() !== '') {
      params.push(`%${q.trim()}%`);
      conditions.push(`(pb.nama_program ILIKE $${params.length} OR pb.kategori_mapel ILIKE $${params.length})`);
    }

    if (mine === 'true' && req.user.role === 'tentor') {
      const profilTentorId = await getProfilTentorIdByUserId(req.user.id);
      if (!profilTentorId) {
        return res.status(200).json({
          status: 'success',
          data: [],
        });
      }
      params.push(profilTentorId);
      conditions.push(`pb.tentor_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT pb.id, pb.tentor_id, pb.nama_program, pb.kategori_mapel,
              pb.jenjang_pendidikan, pb.deskripsi, pb.jumlah_sesi, pb.biaya,
              u.nama_lengkap AS nama_tentor, pt.gelar_akademik,
              pt.keahlian_mapel, pt.jadwal_ketersediaan, pt.kontak_telepon
       FROM program_bimbel pb
       JOIN profil_tentor pt ON pt.id = pb.tentor_id
       JOIN users u ON u.id = pt.user_id
       ${whereClause}
       ORDER BY pb.id DESC`,
      params
    );

    return res.status(200).json({
      status: 'success',
      data: result.rows,
    });
  } catch (err) {
    console.error('Error getPrograms:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memuat daftar program.',
    });
  }
}

/**
 * GET /api/programs/:id
 * Menampilkan rincian satu program bimbel beserta profil dan panduan ketersediaan Tentor.
 */
async function getProgramById(req, res) {
  try {
    const programId = Number(req.params.id);
    if (!Number.isInteger(programId) || programId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID program tidak valid.',
      });
    }

    const result = await pool.query(
      `SELECT pb.id, pb.tentor_id, pb.nama_program, pb.kategori_mapel,
              pb.jenjang_pendidikan, pb.deskripsi, pb.jumlah_sesi, pb.biaya,
              u.nama_lengkap AS nama_tentor, pt.gelar_akademik,
              pt.keahlian_mapel, pt.jadwal_ketersediaan, pt.kontak_telepon
       FROM program_bimbel pb
       JOIN profil_tentor pt ON pt.id = pb.tentor_id
       JOIN users u ON u.id = pt.user_id
       WHERE pb.id = $1`,
      [programId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Program bimbingan tidak ditemukan.',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Error getProgramById:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memuat detail program.',
    });
  }
}

/**
 * POST /api/programs
 * Tentor menambahkan program bimbel baru; tentor_id diisi otomatis dari profil_tentor.id via JWT (SRS REQ-6).
 */
async function createProgram(req, res) {
  try {
    const profilTentorId = await getProfilTentorIdByUserId(req.user.id);
    if (!profilTentorId) {
      return res.status(400).json({
        status: 'error',
        message: 'Lengkapi profil tentor terlebih dahulu sebelum menambahkan program bimbingan.',
      });
    }

    const { nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya } = req.body;

    if (!nama_program || !kategori_mapel || !jenjang_pendidikan || jumlah_sesi === undefined || biaya === undefined) {
      return res.status(400).json({
        status: 'error',
        message: 'Nama program, kategori mapel, jenjang pendidikan, jumlah sesi, dan biaya wajib diisi.',
      });
    }

    const parsedSesi = Number(jumlah_sesi);
    const parsedBiaya = Number(biaya);

    if (!Number.isInteger(parsedSesi) || parsedSesi <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Jumlah sesi harus berupa bilangan bulat lebih dari 0.',
      });
    }

    if (Number.isNaN(parsedBiaya) || parsedBiaya < 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Biaya program tidak boleh bernilai negatif.',
      });
    }

    const result = await pool.query(
      `INSERT INTO program_bimbel (tentor_id, nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, tentor_id, nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya`,
      [
        profilTentorId,
        nama_program.trim(),
        kategori_mapel.trim(),
        jenjang_pendidikan.trim(),
        deskripsi ? deskripsi.trim() : null,
        parsedSesi,
        parsedBiaya,
      ]
    );

    return res.status(201).json({
      status: 'success',
      message: 'Program bimbingan berhasil ditambahkan.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Error createProgram:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat menambahkan program.',
    });
  }
}

/**
 * PUT /api/programs/:id
 * Tentor memperbarui informasi program miliknya sendiri tanpa mengubah tentor_id (SRS REQ-7 & 5.3).
 */
async function updateProgram(req, res) {
  try {
    const programId = Number(req.params.id);
    if (!Number.isInteger(programId) || programId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID program tidak valid.',
      });
    }

    const profilTentorId = await getProfilTentorIdByUserId(req.user.id);
    if (!profilTentorId) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: profil tentor tidak ditemukan.',
      });
    }

    const existing = await pool.query('SELECT id, tentor_id FROM program_bimbel WHERE id = $1', [programId]);
    if (existing.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Program bimbingan tidak ditemukan.',
      });
    }

    if (existing.rows[0].tentor_id !== profilTentorId) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: Anda tidak berhak mengubah program milik Tentor lain.',
      });
    }

    const { nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya } = req.body;

    if (!nama_program || !kategori_mapel || !jenjang_pendidikan || jumlah_sesi === undefined || biaya === undefined) {
      return res.status(400).json({
        status: 'error',
        message: 'Nama program, kategori mapel, jenjang pendidikan, jumlah sesi, dan biaya wajib diisi.',
      });
    }

    const parsedSesi = Number(jumlah_sesi);
    const parsedBiaya = Number(biaya);

    if (!Number.isInteger(parsedSesi) || parsedSesi <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Jumlah sesi harus berupa bilangan bulat lebih dari 0.',
      });
    }

    if (Number.isNaN(parsedBiaya) || parsedBiaya < 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Biaya program tidak boleh bernilai negatif.',
      });
    }

    const result = await pool.query(
      `UPDATE program_bimbel
       SET nama_program = $1,
           kategori_mapel = $2,
           jenjang_pendidikan = $3,
           deskripsi = $4,
           jumlah_sesi = $5,
           biaya = $6
       WHERE id = $7 AND tentor_id = $8
       RETURNING id, tentor_id, nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya`,
      [
        nama_program.trim(),
        kategori_mapel.trim(),
        jenjang_pendidikan.trim(),
        deskripsi ? deskripsi.trim() : null,
        parsedSesi,
        parsedBiaya,
        programId,
        profilTentorId,
      ]
    );

    return res.status(200).json({
      status: 'success',
      message: 'Program bimbingan berhasil diperbarui.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Error updateProgram:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memperbarui program.',
    });
  }
}

/**
 * DELETE /api/programs/:id
 * Tentor menghapus program miliknya sendiri hanya jika belum memiliki jadwal_sesi (ON DELETE RESTRICT - SRS REQ-7).
 */
async function deleteProgram(req, res) {
  try {
    const programId = Number(req.params.id);
    if (!Number.isInteger(programId) || programId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'ID program tidak valid.',
      });
    }

    const profilTentorId = await getProfilTentorIdByUserId(req.user.id);
    if (!profilTentorId) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: profil tentor tidak ditemukan.',
      });
    }

    const existing = await pool.query('SELECT id, tentor_id FROM program_bimbel WHERE id = $1', [programId]);
    if (existing.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Program bimbingan tidak ditemukan.',
      });
    }

    if (existing.rows[0].tentor_id !== profilTentorId) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: Anda tidak berhak menghapus program milik Tentor lain.',
      });
    }

    const jadwalCount = await pool.query(
      'SELECT COUNT(*)::int AS total FROM jadwal_sesi WHERE program_id = $1',
      [programId]
    );
    if (jadwalCount.rows[0].total > 0) {
      return res.status(409).json({
        status: 'error',
        message: 'Program tidak dapat dihapus karena telah memiliki riwayat jadwal sesi.',
      });
    }

    await pool.query('DELETE FROM program_bimbel WHERE id = $1 AND tentor_id = $2', [
      programId,
      profilTentorId,
    ]);

    return res.status(200).json({
      status: 'success',
      message: 'Program bimbingan berhasil dihapus.',
    });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({
        status: 'error',
        message: 'Program tidak dapat dihapus karena telah memiliki riwayat jadwal sesi.',
      });
    }
    console.error('Error deleteProgram:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat menghapus program.',
    });
  }
}

module.exports = {
  getPrograms,
  getProgramById,
  createProgram,
  updateProgram,
  deleteProgram,
};
