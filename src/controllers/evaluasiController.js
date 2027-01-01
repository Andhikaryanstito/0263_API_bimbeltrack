const pool = require('../config/db');

const VALID_KEHADIRAN = ['Hadir', 'Izin', 'Alpa'];
const CATATAN_FORBIDDEN_REGEX = /[<>$%#]|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function validateEvaluasiInput(status_kehadiran, nilai_latihan, catatan_evaluasi) {
  if (!status_kehadiran || !VALID_KEHADIRAN.includes(status_kehadiran)) {
    return {
      error: "Status kehadiran wajib diisi dengan 'Hadir', 'Izin', atau 'Alpa'.",
      normalizedNilai: null,
    };
  }

  if (catatan_evaluasi !== undefined && catatan_evaluasi !== null) {
    const cleanCatatan = String(catatan_evaluasi).trim();
    if (cleanCatatan.length > 500) {
      return {
        error: 'Catatan evaluasi maksimal 500 karakter.',
        normalizedNilai: null,
      };
    }
    if (cleanCatatan.length > 0 && CATATAN_FORBIDDEN_REGEX.test(cleanCatatan)) {
      return {
        error: 'Catatan evaluasi tidak boleh mengandung emoji atau simbol ilegal (< > $ % #).',
        normalizedNilai: null,
      };
    }
  }

  if (status_kehadiran === 'Hadir') {
    if (nilai_latihan === undefined || nilai_latihan === null || nilai_latihan === '') {
      return {
        error: 'Nilai latihan wajib diisi (0 sampai 100) apabila Siswa berstatus Hadir.',
        normalizedNilai: null,
      };
    }
    const parsedNilai = Number(nilai_latihan);
    if (!Number.isInteger(parsedNilai) || parsedNilai < 0 || parsedNilai > 100) {
      return {
        error: 'Nilai latihan harus berupa bilangan bulat antara 0 sampai 100.',
        normalizedNilai: null,
      };
    }
    return { error: null, normalizedNilai: parsedNilai };
  }

  // Status 'Izin' atau 'Alpa' wajib bernilai NULL (SRS REQ-19)
  if (nilai_latihan !== undefined && nilai_latihan !== null && nilai_latihan !== '') {
    return {
      error: 'Nilai latihan harus dikosongkan (NULL) apabila status kehadiran Izin atau Alpa.',
      normalizedNilai: null,
    };
  }
  return { error: null, normalizedNilai: null };
}

/**
 * POST /api/evaluasi
 * Tentor pengampu mencatat presensi & evaluasi pertama kali pada sesi Terjadwal yang telah selesai.
 * INSERT catatan_evaluasi dan UPDATE status_sesi = 'Selesai' berjalan dalam satu transaksi (SRS REQ-17 & REQ-19).
 */
async function createEvaluasi(req, res) {
  const { jadwal_sesi_id, status_kehadiran, nilai_latihan, catatan_evaluasi } = req.body;
  const jadwalId = Number(jadwal_sesi_id);

  if (!Number.isInteger(jadwalId) || jadwalId <= 0) {
    return res.status(400).json({
      status: 'error',
      message: 'ID jadwal sesi tidak valid.',
    });
  }

  const { error, normalizedNilai } = validateEvaluasiInput(
    status_kehadiran,
    nilai_latihan,
    catatan_evaluasi
  );
  if (error) {
    return res.status(400).json({ status: 'error', message: error });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const profilRes = await client.query('SELECT id FROM profil_tentor WHERE user_id = $1', [req.user.id]);
    if (profilRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: profil tentor tidak ditemukan.',
      });
    }
    const profilTentorId = profilRes.rows[0].id;

    // Kunci baris jadwal_sesi agar tidak terjadi pencatatan evaluasi ganda bersamaan
    const jadwalRes = await client.query(
      `SELECT js.id, js.status_sesi, pb.tentor_id,
              ((js.tanggal + js.jam_selesai) <= (NOW() AT TIME ZONE 'Asia/Jakarta')) AS has_ended
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       WHERE js.id = $1
       FOR UPDATE OF js`,
      [jadwalId]
    );

    if (jadwalRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'error',
        message: 'Jadwal sesi tidak ditemukan.',
      });
    }

    const jadwal = jadwalRes.rows[0];
    if (jadwal.tentor_id !== profilTentorId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: Anda bukan Tentor pengampu sesi ini.',
      });
    }

    if (jadwal.status_sesi !== 'Terjadwal') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Evaluasi pertama hanya dapat dicatat pada sesi berstatus Terjadwal.',
      });
    }

    if (!jadwal.has_ended) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Evaluasi hanya dapat dicatat setelah waktu selesai sesi terlewati.',
      });
    }

    const insertRes = await client.query(
      `INSERT INTO catatan_evaluasi (jadwal_sesi_id, status_kehadiran, nilai_latihan, catatan_evaluasi)
       VALUES ($1, $2, $3, $4)
       RETURNING id, jadwal_sesi_id, status_kehadiran, nilai_latihan, catatan_evaluasi,
                 to_char(tanggal_evaluasi, 'YYYY-MM-DD') AS tanggal_evaluasi`,
      [jadwalId, status_kehadiran, normalizedNilai, catatan_evaluasi ? catatan_evaluasi.trim() : null]
    );

    await client.query(
      `UPDATE jadwal_sesi SET status_sesi = 'Selesai' WHERE id = $1`,
      [jadwalId]
    );

    await client.query('COMMIT');
    return res.status(201).json({
      status: 'success',
      message: 'Presensi dan evaluasi belajar berhasil dicatat. Status sesi diperbarui menjadi Selesai.',
      data: insertRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({
        status: 'error',
        message: 'Catatan evaluasi untuk jadwal sesi ini sudah pernah dibuat.',
      });
    }
    console.error('Error createEvaluasi:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat mencatat evaluasi.',
    });
  } finally {
    client.release();
  }
}

/**
 * PUT /api/evaluasi/:id
 * Tentor pengampu memperbarui kehadiran, nilai latihan, dan catatan pada sesi berstatus Selesai
 * tanpa mengubah status_sesi kembali menjadi Terjadwal (SRS REQ-18 & REQ-19).
 */
async function updateEvaluasi(req, res) {
  try {
    const evaluasiId = Number(req.params.id);
    if (!Number.isInteger(evaluasiId) || evaluasiId <= 0) {
      return res.status(400).json({ status: 'error', message: 'ID evaluasi tidak valid.' });
    }

    const { status_kehadiran, nilai_latihan, catatan_evaluasi } = req.body;
    const { error, normalizedNilai } = validateEvaluasiInput(
    status_kehadiran,
    nilai_latihan,
    catatan_evaluasi
  );
    if (error) {
      return res.status(400).json({ status: 'error', message: error });
    }

    const profilRes = await pool.query('SELECT id FROM profil_tentor WHERE user_id = $1', [req.user.id]);
    if (profilRes.rows.length === 0) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: profil tentor tidak ditemukan.',
      });
    }
    const profilTentorId = profilRes.rows[0].id;

    const existingRes = await pool.query(
      `SELECT ce.id, js.status_sesi, pb.tentor_id
       FROM catatan_evaluasi ce
       JOIN jadwal_sesi js ON js.id = ce.jadwal_sesi_id
       JOIN program_bimbel pb ON pb.id = js.program_id
       WHERE ce.id = $1`,
      [evaluasiId]
    );

    if (existingRes.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'Catatan evaluasi tidak ditemukan.',
      });
    }

    const existing = existingRes.rows[0];
    if (existing.tentor_id !== profilTentorId) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: Anda bukan Tentor pengampu evaluasi ini.',
      });
    }

    if (existing.status_sesi !== 'Selesai') {
      return res.status(400).json({
        status: 'error',
        message: 'Pembaruan evaluasi hanya diizinkan pada sesi yang telah berstatus Selesai.',
      });
    }

    const updated = await pool.query(
      `UPDATE catatan_evaluasi
       SET status_kehadiran = $1,
           nilai_latihan = $2,
           catatan_evaluasi = $3
       WHERE id = $4
       RETURNING id, jadwal_sesi_id, status_kehadiran, nilai_latihan, catatan_evaluasi,
                 to_char(tanggal_evaluasi, 'YYYY-MM-DD') AS tanggal_evaluasi`,
      [status_kehadiran, normalizedNilai, catatan_evaluasi ? catatan_evaluasi.trim() : null, evaluasiId]
    );

    return res.status(200).json({
      status: 'success',
      message: 'Catatan evaluasi berhasil diperbarui.',
      data: updated.rows[0],
    });
  } catch (err) {
    console.error('Error updateEvaluasi:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memperbarui evaluasi.',
    });
  }
}

/**
 * GET /api/evaluasi
 * Melihat dan mencari (?q=) riwayat evaluasi sesuai kepemilikan peran pada JWT (SRS REQ-20).
 */
async function getEvaluasi(req, res) {
  try {
    const { q } = req.query;

    if (req.user.role === 'siswa') {
      const params = [req.user.id];
      let searchClause = '';
      if (q && q.trim() !== '') {
        params.push(`%${q.trim()}%`);
        searchClause = `AND (pb.nama_program ILIKE $${params.length} OR u_tentor.nama_lengkap ILIKE $${params.length} OR COALESCE(ce.catatan_evaluasi, '') ILIKE $${params.length})`;
      }

      const result = await pool.query(
        `SELECT ce.id, ce.jadwal_sesi_id, ce.status_kehadiran, ce.nilai_latihan,
                ce.catatan_evaluasi, to_char(ce.tanggal_evaluasi, 'YYYY-MM-DD') AS tanggal_evaluasi,
                to_char(js.tanggal, 'YYYY-MM-DD') AS tanggal_sesi,
                to_char(js.jam_mulai, 'HH24:MI') AS jam_mulai,
                to_char(js.jam_selesai, 'HH24:MI') AS jam_selesai,
                pb.nama_program, pb.kategori_mapel, pb.tentor_id,
                u_tentor.nama_lengkap AS nama_tentor,
                pt.gelar_akademik
         FROM catatan_evaluasi ce
         JOIN jadwal_sesi js ON js.id = ce.jadwal_sesi_id
         JOIN program_bimbel pb ON pb.id = js.program_id
         JOIN profil_tentor pt ON pt.id = pb.tentor_id
         JOIN users u_tentor ON u_tentor.id = pt.user_id
         WHERE js.siswa_id = $1
           ${searchClause}
         ORDER BY ce.tanggal_evaluasi DESC, ce.id DESC`,
        params
      );

      return res.status(200).json({ status: 'success', data: result.rows });
    }

    // Role Tentor
    const profilRes = await pool.query('SELECT id FROM profil_tentor WHERE user_id = $1', [req.user.id]);
    if (profilRes.rows.length === 0) {
      return res.status(200).json({ status: 'success', data: [] });
    }

    const params = [profilRes.rows[0].id];
    let searchClause = '';
    if (q && q.trim() !== '') {
      params.push(`%${q.trim()}%`);
      searchClause = `AND (pb.nama_program ILIKE $${params.length} OR u_siswa.nama_lengkap ILIKE $${params.length} OR u_siswa.email ILIKE $${params.length} OR COALESCE(ce.catatan_evaluasi, '') ILIKE $${params.length})`;
    }

    const result = await pool.query(
      `SELECT ce.id, ce.jadwal_sesi_id, ce.status_kehadiran, ce.nilai_latihan,
              ce.catatan_evaluasi, to_char(ce.tanggal_evaluasi, 'YYYY-MM-DD') AS tanggal_evaluasi,
              to_char(js.tanggal, 'YYYY-MM-DD') AS tanggal_sesi,
              to_char(js.jam_mulai, 'HH24:MI') AS jam_mulai,
              to_char(js.jam_selesai, 'HH24:MI') AS jam_selesai,
              js.siswa_id, pb.nama_program, pb.kategori_mapel,
              u_siswa.nama_lengkap AS nama_siswa,
              u_siswa.email AS email_siswa
       FROM catatan_evaluasi ce
       JOIN jadwal_sesi js ON js.id = ce.jadwal_sesi_id
       JOIN program_bimbel pb ON pb.id = js.program_id
       JOIN users u_siswa ON u_siswa.id = js.siswa_id
       WHERE pb.tentor_id = $1
         ${searchClause}
       ORDER BY ce.tanggal_evaluasi DESC, ce.id DESC`,
      params
    );

    return res.status(200).json({ status: 'success', data: result.rows });
  } catch (err) {
    console.error('Error getEvaluasi:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memuat riwayat evaluasi.',
    });
  }
}

module.exports = {
  createEvaluasi,
  updateEvaluasi,
  getEvaluasi,
};
