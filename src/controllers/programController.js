const pool = require('../config/db');

const VALID_JENJANG = ['SD', 'SMP', 'SMA', 'UTBK/Umum'];
const JUDUL_PROGRAM_REGEX = /^[A-Za-z0-9 \-&\(\)\/\+]+$/;
const DESKRIPSI_FORBIDDEN_REGEX = /[<>$%#]/;

function formatTitleCase(text) {
  return text
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      if (/^[A-Z0-9]{2,}$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function parseTentorSubjects(raw) {
  if (!raw) return [];
  const commaParts = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const result = [];
  for (const part of commaParts) {
    if (part.toLowerCase() === 'algoritma & pemrograman') {
      result.push('Algoritma & Pemrograman');
    } else if (part.includes(' & ')) {
      part
        .split(' & ')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => result.push(s));
    } else {
      result.push(part);
    }
  }
  return result;
}

// Validasi ganda data program bimbel di sisi server (constraint DB CHECK biaya >= 0 tetap utuh)
function validateProgramInput(
  { nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya },
  allowedSubjects
) {
  if (
    !nama_program ||
    !kategori_mapel ||
    !jenjang_pendidikan ||
    jumlah_sesi === undefined ||
    biaya === undefined
  ) {
    return {
      error: 'Nama program, kategori mapel, jenjang pendidikan, jumlah sesi, dan biaya wajib diisi.',
    };
  }

  const trimmedNama = String(nama_program).trim();
  if (trimmedNama.length < 5 || trimmedNama.length > 60) {
    return { error: 'Nama program harus antara 5 sampai 60 karakter.' };
  }
  if (!JUDUL_PROGRAM_REGEX.test(trimmedNama)) {
    return {
      error: 'Nama program hanya boleh berisi huruf, angka, spasi, dan tanda baca wajar (- & ( ) / +).',
    };
  }
  if ((trimmedNama.match(/[A-Za-z]/g) || []).length < 2) {
    return { error: 'Nama program wajib mengandung minimal 2 huruf.' };
  }

  const trimmedMapel = String(kategori_mapel).trim();
  if (allowedSubjects.length > 0) {
    const isMatched = allowedSubjects.some(
      (s) => s.toLowerCase() === trimmedMapel.toLowerCase()
    );
    if (!isMatched) {
      return {
        error: `Mata pelajaran '${trimmedMapel}' tidak sesuai dengan keahlian pada Profil Tentor Anda.`,
      };
    }
  }

  const trimmedJenjang = String(jenjang_pendidikan).trim();
  if (!VALID_JENJANG.includes(trimmedJenjang)) {
    return {
      error: `Jenjang pendidikan tidak valid. Pilih salah satu: ${VALID_JENJANG.join(', ')}.`,
    };
  }

  const trimmedDeskripsi = deskripsi ? String(deskripsi).trim() : null;
  if (trimmedDeskripsi && DESKRIPSI_FORBIDDEN_REGEX.test(trimmedDeskripsi)) {
    return { error: 'Deskripsi materi tidak boleh mengandung simbol < > $ % #.' };
  }

  const parsedSesi = Number(jumlah_sesi);
  if (!Number.isInteger(parsedSesi) || parsedSesi < 1 || parsedSesi > 100) {
    return { error: 'Jumlah sesi harus berupa bilangan bulat antara 1 sampai 100.' };
  }

  const parsedBiaya = Number(biaya);
  if (!Number.isFinite(parsedBiaya) || parsedBiaya < 20000 || parsedBiaya > 10000000) {
    return { error: 'Biaya program harus antara Rp 20.000 sampai Rp 10.000.000.' };
  }
  const minBiayaPerSesi = 20000;
  const minTotalBiaya = parsedSesi * minBiayaPerSesi;
  if (parsedBiaya < minTotalBiaya) {
    const formattedMin = minTotalBiaya.toLocaleString('id-ID');
    return {
      error: `Biaya minimal Rp 20.000 per pertemuan (untuk ${parsedSesi} pertemuan minimal Rp ${formattedMin}).`,
    };
  }

  return {
    error: null,
    data: {
      namaProgram: formatTitleCase(trimmedNama),
      kategoriMapel: trimmedMapel,
      jenjangPendidikan: trimmedJenjang,
      deskripsi: trimmedDeskripsi,
      jumlahSesi: parsedSesi,
      biaya: Math.round(parsedBiaya),
    },
  };
}

async function getProfilTentorByUserId(userId) {
  const result = await pool.query(
    'SELECT id, keahlian_mapel FROM profil_tentor WHERE user_id = $1',
    [userId]
  );
  return result.rows.length > 0 ? result.rows[0] : null;
}

async function getProfilTentorIdByUserId(userId) {
  const profil = await getProfilTentorByUserId(userId);
  return profil ? profil.id : null;
}

/**
 * GET /api/programs
 * Menampilkan katalog program bimbel + profil Tentor, mendukung pencarian ?q= (SRS REQ-10 & REQ-11)
 * serta filter ?mine=true khusus Tentor untuk daftar program miliknya sendiri (SRS REQ-8).
 */
async function getPrograms(req, res) {
  try {
    const { q, mine } = req.query;
    const conditions = [];
    const params = [];

    if (q && q.trim() !== '') {
      params.push(`%${q.trim()}%`);
      conditions.push(
        `(pb.nama_program ILIKE $${params.length} OR pb.kategori_mapel ILIKE $${params.length} OR u.nama_lengkap ILIKE $${params.length})`
      );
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
 * GET /api/programs/me
 * Alias khusus Tentor untuk mengambil daftar program miliknya sendiri (selaras SRS Activity Diagram B.2.7).
 */
async function getMyPrograms(req, res) {
  req.query.mine = 'true';
  return getPrograms(req, res);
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
 * Tentor menambahkan program bimbel baru; tentor_id diisi otomatis dari profil_tentor.id via JWT (SRS REQ-7).
 */
async function createProgram(req, res) {
  try {
    const profil = await getProfilTentorByUserId(req.user.id);
    if (!profil) {
      return res.status(400).json({
        status: 'error',
        message: 'Lengkapi profil tentor terlebih dahulu sebelum menambahkan program bimbingan.',
      });
    }

    const allowedSubjects = parseTentorSubjects(profil.keahlian_mapel);
    const validated = validateProgramInput(req.body, allowedSubjects);
    if (validated.error) {
      return res.status(400).json({
        status: 'error',
        message: validated.error,
      });
    }

    const result = await pool.query(
      `INSERT INTO program_bimbel (tentor_id, nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, tentor_id, nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya`,
      [
        profil.id,
        validated.data.namaProgram,
        validated.data.kategoriMapel,
        validated.data.jenjangPendidikan,
        validated.data.deskripsi,
        validated.data.jumlahSesi,
        validated.data.biaya,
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
 * Tentor memperbarui informasi program miliknya sendiri tanpa mengubah tentor_id (SRS REQ-8 & 5.3).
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

    const profil = await getProfilTentorByUserId(req.user.id);
    if (!profil) {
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

    if (existing.rows[0].tentor_id !== profil.id) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: Anda tidak berhak mengubah program milik Tentor lain.',
      });
    }

    const allowedSubjects = parseTentorSubjects(profil.keahlian_mapel);
    const validated = validateProgramInput(req.body, allowedSubjects);
    if (validated.error) {
      return res.status(400).json({
        status: 'error',
        message: validated.error,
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
        validated.data.namaProgram,
        validated.data.kategoriMapel,
        validated.data.jenjangPendidikan,
        validated.data.deskripsi,
        validated.data.jumlahSesi,
        validated.data.biaya,
        programId,
        profil.id,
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
 * Tentor menghapus program miliknya sendiri hanya jika belum memiliki jadwal_sesi (ON DELETE RESTRICT - SRS REQ-8).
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
  getMyPrograms,
  getProgramById,
  createProgram,
  updateProgram,
  deleteProgram,
};
