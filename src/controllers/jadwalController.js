const pool = require('../config/db');

const VALID_METODE = ['Tatap Muka', 'Online'];
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}(:\d{2})?$/;
const MIN_DURATION_MINUTES = 30;
const MAX_DURATION_MINUTES = 180;
const DAYS_ORDER = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const JS_DAY_TO_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const TIME_PAIR_REGEX = /(\d{1,2}[:.]\d{2})\s*[-–]\s*(\d{1,2}[:.]\d{2})/;

function toMinutes(timeStr) {
  const [h, m] = timeStr.replace('.', ':').split(':').map(Number);
  return h * 60 + m;
}

// Parse jadwal_ketersediaan Tentor (mendukung format baru & format lama seed.js)
function parseAvailability(raw) {
  if (!raw || typeof raw !== 'string' || !raw.trim()) return null;

  const selectedDays = new Set();
  const rangeRegex = /(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu)\s*[-–]\s*(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu)/gi;
  let rangeMatch;
  while ((rangeMatch = rangeRegex.exec(raw)) !== null) {
    const startIdx = DAYS_ORDER.findIndex((d) => d.toLowerCase() === rangeMatch[1].toLowerCase());
    const endIdx = DAYS_ORDER.findIndex((d) => d.toLowerCase() === rangeMatch[2].toLowerCase());
    if (startIdx !== -1 && endIdx !== -1 && startIdx <= endIdx) {
      for (let i = startIdx; i <= endIdx; i++) {
        selectedDays.add(DAYS_ORDER[i]);
      }
    }
  }
  for (const day of DAYS_ORDER) {
    if (new RegExp(`\\b${day}\\b`, 'i').test(raw)) {
      selectedDays.add(day);
    }
  }

  const timeMatch = TIME_PAIR_REGEX.exec(raw);
  if (selectedDays.size === 0 || !timeMatch) return null;

  const startMin = toMinutes(timeMatch[1]);
  const endMin = toMinutes(timeMatch[2]);
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) return null;

  return {
    days: selectedDays,
    startTime: timeMatch[1].replace('.', ':').padStart(5, '0'),
    endTime: timeMatch[2].replace('.', ':').padStart(5, '0'),
    startMin,
    endMin,
  };
}

// Validasi hari & rentang jam booking terhadap ketersediaan Tentor
function validateAgainstAvailability(rawAvailability, tanggal, jamMulai, jamSelesai) {
  const avail = parseAvailability(rawAvailability);
  if (!avail) return null;

  const parsedDate = new Date(`${tanggal}T00:00:00Z`);
  const dayName = JS_DAY_TO_ID[parsedDate.getUTCDay()];
  if (!avail.days.has(dayName)) {
    const availableDays = DAYS_ORDER.filter((d) => avail.days.has(d)).join(', ');
    return `Tentor tidak tersedia pada hari ${dayName}. Pilih hari sesuai ketersediaan Tentor (${availableDays}).`;
  }

  const reqStart = toMinutes(jamMulai);
  const reqEnd = toMinutes(jamSelesai);
  if (reqStart < avail.startMin || reqEnd > avail.endMin) {
    return `Jam sesi harus berada dalam rentang ketersediaan Tentor (${avail.startTime} - ${avail.endTime} WIB).`;
  }
  return null;
}

function validateScheduleInput(tanggal, jam_mulai, jam_selesai, metode_belajar) {
  if (!tanggal || !jam_mulai || !jam_selesai || !metode_belajar) {
    return 'Tanggal, jam mulai, jam selesai, dan metode belajar wajib diisi.';
  }
  if (!DATE_REGEX.test(tanggal)) {
    return 'Format tanggal tidak valid (gunakan YYYY-MM-DD).';
  }
  if (!TIME_REGEX.test(jam_mulai) || !TIME_REGEX.test(jam_selesai)) {
    return 'Format jam tidak valid (gunakan HH:MM).';
  }
  const durationMinutes = toMinutes(jam_selesai) - toMinutes(jam_mulai);
  if (durationMinutes <= 0) {
    return 'Jam selesai harus lebih besar dari jam mulai pada tanggal yang sama.';
  }
  if (durationMinutes < MIN_DURATION_MINUTES) {
    return `Durasi sesi minimal ${MIN_DURATION_MINUTES} menit.`;
  }
  if (durationMinutes > MAX_DURATION_MINUTES) {
    return `Durasi sesi maksimal ${MAX_DURATION_MINUTES / 60} jam (${MAX_DURATION_MINUTES} menit).`;
  }
  if (durationMinutes % 30 !== 0) {
    return 'Durasi sesi harus kelipatan 30 menit (30, 60, 90, 120, 150, atau 180 menit).';
  }
  if (!VALID_METODE.includes(metode_belajar)) {
    return "Metode belajar tidak valid. Pilih 'Tatap Muka' atau 'Online'.";
  }
  return null;
}

/**
 * Mengecek irisan jadwal aktif untuk Siswa maupun Tentor pengampu di dalam transaksi (SRS REQ-16).
 * Jadwal aktif mencakup:
 * - Menunggu yang gabungan (tanggal + jam_mulai) belum lewat
 * - Terjadwal yang gabungan (tanggal + jam_selesai) belum lewat
 */
async function hasScheduleConflict(client, { siswaId, tentorId, tanggal, jamMulai, jamSelesai, excludeJadwalId = null }) {
  const params = [siswaId, tentorId, tanggal, jamMulai, jamSelesai];
  let excludeClause = '';

  if (excludeJadwalId !== null) {
    params.push(excludeJadwalId);
    excludeClause = `AND js.id <> $${params.length}`;
  }

  const conflictResult = await client.query(
    `SELECT js.id
     FROM jadwal_sesi js
     JOIN program_bimbel pb ON pb.id = js.program_id
     WHERE js.tanggal = $3::date
       AND (js.siswa_id = $1 OR pb.tentor_id = $2)
       AND js.jam_mulai < $5::time
       AND js.jam_selesai > $4::time
       AND (
         (js.status_sesi = 'Menunggu' AND (js.tanggal + js.jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta'))
         OR (js.status_sesi = 'Terjadwal' AND (js.tanggal + js.jam_selesai) > (NOW() AT TIME ZONE 'Asia/Jakarta'))
       )
       ${excludeClause}
     LIMIT 1`,
    params
  );

  return conflictResult.rows.length > 0;
}

/**
 * POST /api/jadwal
 * Siswa memesan jadwal sesi baru dalam transaksi PostgreSQL dengan penguncian baris
 * Siswa lalu Tentor secara berurutan untuk mencegah bentrok dan race condition (SRS REQ-12 & REQ-16).
 */
async function createJadwal(req, res) {
  const { program_id, tanggal, jam_mulai, jam_selesai, metode_belajar } = req.body;
  const programId = Number(program_id);

  if (!Number.isInteger(programId) || programId <= 0) {
    return res.status(400).json({
      status: 'error',
      message: 'ID program wajib diisi dengan nilai yang valid.',
    });
  }

  const inputError = validateScheduleInput(tanggal, jam_mulai, jam_selesai, metode_belajar);
  if (inputError) {
    return res.status(400).json({ status: 'error', message: inputError });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Validasi waktu pada sisi PostgreSQL (WIB / Asia/Jakarta) sesuai SRS REQ-16 + batas maxDate +90 hari
    const timeCheck = await client.query(
      `SELECT ($2::time > $1::time) AS valid_range,
              (($3::date + $1::time) > (NOW() AT TIME ZONE 'Asia/Jakarta')) AS is_future,
              ($3::date <= ((NOW() AT TIME ZONE 'Asia/Jakarta')::date + 90)) AS within_max_days`,
      [jam_mulai, jam_selesai, tanggal]
    );

    if (!timeCheck.rows[0].valid_range) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Jam selesai harus lebih besar dari jam mulai pada tanggal yang sama.',
      });
    }

    if (!timeCheck.rows[0].is_future) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Waktu mulai jadwal harus berada di masa depan.',
      });
    }

    if (!timeCheck.rows[0].within_max_days) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Tanggal pemesanan maksimal 90 hari ke depan.',
      });
    }

    const programRes = await client.query(
      `SELECT pb.id, pb.tentor_id, pt.jadwal_ketersediaan
       FROM program_bimbel pb
       JOIN profil_tentor pt ON pt.id = pb.tentor_id
       WHERE pb.id = $1`,
      [programId]
    );
    if (programRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'error',
        message: 'Program bimbingan tidak ditemukan.',
      });
    }

    const tentorId = programRes.rows[0].tentor_id;
    const availError = validateAgainstAvailability(
      programRes.rows[0].jadwal_ketersediaan,
      tanggal,
      jam_mulai,
      jam_selesai
    );
    if (availError) {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: availError });
    }

    // Penguncian baris dalam urutan konsisten: Siswa terlebih dahulu, lalu Tentor (mencegah deadlock)
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
    await client.query('SELECT id FROM profil_tentor WHERE id = $1 FOR UPDATE', [tentorId]);

    const conflict = await hasScheduleConflict(client, {
      siswaId: req.user.id,
      tentorId,
      tanggal,
      jamMulai: jam_mulai,
      jamSelesai: jam_selesai,
    });

    if (conflict) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        status: 'error',
        message: 'Jadwal bentrok dengan sesi aktif milik Siswa atau Tentor pada waktu tersebut.',
      });
    }

    const insertRes = await client.query(
      `INSERT INTO jadwal_sesi (program_id, siswa_id, tanggal, jam_mulai, jam_selesai, metode_belajar, status_sesi)
       VALUES ($1, $2, $3::date, $4::time, $5::time, $6, 'Menunggu')
       RETURNING id, program_id, siswa_id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal,
                 to_char(jam_mulai, 'HH24:MI') AS jam_mulai,
                 to_char(jam_selesai, 'HH24:MI') AS jam_selesai,
                 metode_belajar, status_sesi`,
      [programId, req.user.id, tanggal, jam_mulai, jam_selesai, metode_belajar]
    );

    await client.query('COMMIT');
    return res.status(201).json({
      status: 'success',
      message: 'Pengajuan jadwal sesi berhasil dikirim dan menunggu konfirmasi Tentor.',
      data: insertRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error createJadwal:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memesan jadwal sesi.',
    });
  } finally {
    client.release();
  }
}

/**
 * GET /api/jadwal
 * Menampilkan daftar jadwal sesuai peran (Siswa melihat miliknya; Tentor melihat jadwal program
 * yang diampunya serta mendukung pencarian ?q= berdasarkan nama Siswa - SRS REQ-12 & REQ-15).
 */
async function getJadwal(req, res) {
  try {
    const { q } = req.query;

    if (req.user.role === 'siswa') {
      const result = await pool.query(
        `SELECT js.id, js.program_id, js.siswa_id, pb.tentor_id,
                to_char(js.tanggal, 'YYYY-MM-DD') AS tanggal,
                to_char(js.jam_mulai, 'HH24:MI') AS jam_mulai,
                to_char(js.jam_selesai, 'HH24:MI') AS jam_selesai,
                js.metode_belajar, js.status_sesi,
                pb.nama_program, pb.kategori_mapel, pb.jenjang_pendidikan,
                u_tentor.nama_lengkap AS nama_tentor,
                pt.gelar_akademik, pt.keahlian_mapel, pt.jadwal_ketersediaan,
                (js.status_sesi = 'Menunggu' AND (js.tanggal + js.jam_mulai) <= (NOW() AT TIME ZONE 'Asia/Jakarta')) AS is_expired,
                ((js.tanggal + js.jam_mulai) <= (NOW() AT TIME ZONE 'Asia/Jakarta')) AS has_started,
                ((js.tanggal + js.jam_selesai) <= (NOW() AT TIME ZONE 'Asia/Jakarta')) AS has_ended
         FROM jadwal_sesi js
         JOIN program_bimbel pb ON pb.id = js.program_id
         JOIN profil_tentor pt ON pt.id = pb.tentor_id
         JOIN users u_tentor ON u_tentor.id = pt.user_id
         WHERE js.siswa_id = $1
         ORDER BY
           CASE
             WHEN js.status_sesi = 'Menunggu' AND (js.tanggal + js.jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta') THEN 1
             WHEN js.status_sesi = 'Terjadwal' THEN 2
             ELSE 3
           END ASC,
           js.tanggal ASC, js.jam_mulai ASC`,
        [req.user.id]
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
      searchClause = `AND (u_siswa.nama_lengkap ILIKE $${params.length} OR u_siswa.email ILIKE $${params.length} OR pb.nama_program ILIKE $${params.length})`;
    }

    const result = await pool.query(
      `SELECT js.id, js.program_id, js.siswa_id, pb.tentor_id,
              to_char(js.tanggal, 'YYYY-MM-DD') AS tanggal,
              to_char(js.jam_mulai, 'HH24:MI') AS jam_mulai,
              to_char(js.jam_selesai, 'HH24:MI') AS jam_selesai,
              js.metode_belajar, js.status_sesi,
              pb.nama_program, pb.kategori_mapel, pb.jenjang_pendidikan,
              u_siswa.nama_lengkap AS nama_siswa,
              u_siswa.email AS email_siswa,
              (js.status_sesi = 'Menunggu' AND (js.tanggal + js.jam_mulai) <= (NOW() AT TIME ZONE 'Asia/Jakarta')) AS is_expired,
              ((js.tanggal + js.jam_mulai) <= (NOW() AT TIME ZONE 'Asia/Jakarta')) AS has_started,
              ((js.tanggal + js.jam_selesai) <= (NOW() AT TIME ZONE 'Asia/Jakarta')) AS has_ended
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       JOIN users u_siswa ON u_siswa.id = js.siswa_id
       WHERE pb.tentor_id = $1
         ${searchClause}
       ORDER BY
         CASE
           WHEN js.status_sesi = 'Menunggu' AND (js.tanggal + js.jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta') THEN 1
           WHEN js.status_sesi = 'Terjadwal' THEN 2
           ELSE 3
         END ASC,
         js.tanggal ASC, js.jam_mulai ASC`,
      params
    );

    return res.status(200).json({ status: 'success', data: result.rows });
  } catch (err) {
    console.error('Error getJadwal:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memuat daftar jadwal.',
    });
  }
}

/**
 * PUT /api/jadwal/:id
 * Reschedule oleh Siswa pemilik jadwal (status Menunggu/Terjadwal, sebelum jam mulai).
 * Program & Tentor tetap, validasi bentrok dalam transaksi, status kembali menjadi Menunggu (SRS REQ-13).
 */
async function rescheduleJadwal(req, res) {
  const jadwalId = Number(req.params.id);
  if (!Number.isInteger(jadwalId) || jadwalId <= 0) {
    return res.status(400).json({ status: 'error', message: 'ID jadwal tidak valid.' });
  }

  const { tanggal, jam_mulai, jam_selesai, metode_belajar } = req.body;
  const inputError = validateScheduleInput(tanggal, jam_mulai, jam_selesai, metode_belajar);
  if (inputError) {
    return res.status(400).json({ status: 'error', message: inputError });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const timeCheck = await client.query(
      `SELECT ($2::time > $1::time) AS valid_range,
              (($3::date + $1::time) > (NOW() AT TIME ZONE 'Asia/Jakarta')) AS is_future,
              ($3::date <= ((NOW() AT TIME ZONE 'Asia/Jakarta')::date + 90)) AS within_max_days`,
      [jam_mulai, jam_selesai, tanggal]
    );

    if (!timeCheck.rows[0].valid_range) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Jam selesai harus lebih besar dari jam mulai pada tanggal yang sama.',
      });
    }

    if (!timeCheck.rows[0].is_future) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Waktu mulai jadwal baru harus berada di masa depan.',
      });
    }

    if (!timeCheck.rows[0].within_max_days) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Tanggal reschedule maksimal 90 hari ke depan.',
      });
    }

    const existingRes = await client.query(
      `SELECT js.id, js.siswa_id, js.status_sesi, pb.tentor_id, pt.jadwal_ketersediaan,
              ((js.tanggal + js.jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta')) AS not_started
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       JOIN profil_tentor pt ON pt.id = pb.tentor_id
       WHERE js.id = $1`,
      [jadwalId]
    );

    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ status: 'error', message: 'Jadwal sesi tidak ditemukan.' });
    }

    const jadwal = existingRes.rows[0];
    if (jadwal.siswa_id !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: Anda tidak berhak mengubah jadwal milik Siswa lain.',
      });
    }

    if (!['Menunggu', 'Terjadwal'].includes(jadwal.status_sesi) || !jadwal.not_started) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Hanya jadwal berstatus Menunggu atau Terjadwal yang belum dimulai yang dapat diubah.',
      });
    }

    const availError = validateAgainstAvailability(
      jadwal.jadwal_ketersediaan,
      tanggal,
      jam_mulai,
      jam_selesai
    );
    if (availError) {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: availError });
    }

    // Penguncian baris konsisten: Siswa lalu Tentor
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
    await client.query('SELECT id FROM profil_tentor WHERE id = $1 FOR UPDATE', [jadwal.tentor_id]);

    const conflict = await hasScheduleConflict(client, {
      siswaId: req.user.id,
      tentorId: jadwal.tentor_id,
      tanggal,
      jamMulai: jam_mulai,
      jamSelesai: jam_selesai,
      excludeJadwalId: jadwalId,
    });

    if (conflict) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        status: 'error',
        message: 'Jadwal baru bentrok dengan sesi aktif milik Siswa atau Tentor.',
      });
    }

    const updated = await client.query(
      `UPDATE jadwal_sesi
       SET tanggal = $1::date,
           jam_mulai = $2::time,
           jam_selesai = $3::time,
           metode_belajar = $4,
           status_sesi = 'Menunggu'
       WHERE id = $5 AND siswa_id = $6
       RETURNING id, program_id, siswa_id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal,
                 to_char(jam_mulai, 'HH24:MI') AS jam_mulai,
                 to_char(jam_selesai, 'HH24:MI') AS jam_selesai,
                 metode_belajar, status_sesi`,
      [tanggal, jam_mulai, jam_selesai, metode_belajar, jadwalId, req.user.id]
    );

    await client.query('COMMIT');
    return res.status(200).json({
      status: 'success',
      message: 'Jadwal berhasil diubah dan kembali menunggu persetujuan Tentor.',
      data: updated.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error rescheduleJadwal:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat mengubah jadwal sesi.',
    });
  } finally {
    client.release();
  }
}

/**
 * PUT /api/jadwal/:id/status
 * Tentor pengampu menyetujui (Terjadwal) atau menolak (Ditolak) pengajuan Menunggu
 * yang belum melewati waktu mulai di dalam transaksi anti-bentrok (SRS REQ-15 & REQ-16).
 */
async function updateStatusJadwal(req, res) {
  const jadwalId = Number(req.params.id);
  const { status_sesi } = req.body;

  if (!Number.isInteger(jadwalId) || jadwalId <= 0) {
    return res.status(400).json({ status: 'error', message: 'ID jadwal tidak valid.' });
  }

  if (!['Terjadwal', 'Ditolak'].includes(status_sesi)) {
    return res.status(400).json({
      status: 'error',
      message: "Status konfirmasi harus bernilai 'Terjadwal' atau 'Ditolak'.",
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const profilRes = await client.query('SELECT id FROM profil_tentor WHERE user_id = $1', [req.user.id]);
    if (profilRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(403).json({ status: 'error', message: 'Profil tentor tidak ditemukan.' });
    }
    const profilTentorId = profilRes.rows[0].id;

    const existingRes = await client.query(
      `SELECT js.id, js.siswa_id, js.status_sesi, pb.tentor_id,
              to_char(js.tanggal, 'YYYY-MM-DD') AS tanggal,
              to_char(js.jam_mulai, 'HH24:MI:SS') AS jam_mulai,
              to_char(js.jam_selesai, 'HH24:MI:SS') AS jam_selesai,
              ((js.tanggal + js.jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta')) AS not_started
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       WHERE js.id = $1`,
      [jadwalId]
    );

    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ status: 'error', message: 'Jadwal sesi tidak ditemukan.' });
    }

    const jadwal = existingRes.rows[0];
    if (jadwal.tentor_id !== profilTentorId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: Anda bukan Tentor pengampu jadwal ini.',
      });
    }

    // Kunci baris berurutan (Siswa lalu Tentor) agar persetujuan aman dari race condition
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [jadwal.siswa_id]);
    await client.query('SELECT id FROM profil_tentor WHERE id = $1 FOR UPDATE', [jadwal.tentor_id]);

    // Baca ulang status terbaru setelah baris terkunci
    const lockedRes = await client.query(
      `SELECT status_sesi, ((tanggal + jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta')) AS not_started
       FROM jadwal_sesi
       WHERE id = $1
       FOR UPDATE`,
      [jadwalId]
    );
    const locked = lockedRes.rows[0];

    if (locked.status_sesi !== 'Menunggu') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Hanya pengajuan berstatus Menunggu yang dapat dikonfirmasi.',
      });
    }

    if (!locked.not_started) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'error',
        message: 'Pengajuan jadwal ini sudah kedaluwarsa karena waktu mulai telah terlewati.',
      });
    }

    // Saat menyetujui menjadi Terjadwal, cek ulang bentrok lintas program untuk Siswa maupun Tentor
    if (status_sesi === 'Terjadwal') {
      const conflict = await hasScheduleConflict(client, {
        siswaId: jadwal.siswa_id,
        tentorId: jadwal.tentor_id,
        tanggal: jadwal.tanggal,
        jamMulai: jadwal.jam_mulai,
        jamSelesai: jadwal.jam_selesai,
        excludeJadwalId: jadwalId,
      });
      if (conflict) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          status: 'error',
          message: 'Tidak dapat menyetujui: jadwal bentrok dengan sesi aktif milik Siswa atau Tentor.',
        });
      }
    }

    const updated = await client.query(
      `UPDATE jadwal_sesi
       SET status_sesi = $1
       WHERE id = $2
       RETURNING id, program_id, siswa_id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal,
                 to_char(jam_mulai, 'HH24:MI') AS jam_mulai,
                 to_char(jam_selesai, 'HH24:MI') AS jam_selesai,
                 metode_belajar, status_sesi`,
      [status_sesi, jadwalId]
    );

    await client.query('COMMIT');
    return res.status(200).json({
      status: 'success',
      message: status_sesi === 'Terjadwal' ? 'Jadwal sesi berhasil disetujui.' : 'Pengajuan jadwal sesi ditolak.',
      data: updated.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error updateStatusJadwal:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memproses konfirmasi jadwal.',
    });
  } finally {
    client.release();
  }
}

/**
 * PUT /api/jadwal/:id/batal
 * Pembatalan jadwal (status menjadi Dibatalkan tanpa menghapus baris data - SRS REQ-14):
 * - Siswa pemilik: boleh membatalkan status Menunggu atau Terjadwal sebelum jam mulai.
 * - Tentor pengampu: boleh membatalkan status Terjadwal sebelum jam mulai.
 */
async function batalJadwal(req, res) {
  try {
    const jadwalId = Number(req.params.id);
    if (!Number.isInteger(jadwalId) || jadwalId <= 0) {
      return res.status(400).json({ status: 'error', message: 'ID jadwal tidak valid.' });
    }

    const existingRes = await pool.query(
      `SELECT js.id, js.siswa_id, js.status_sesi, pb.tentor_id,
              ((js.tanggal + js.jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta')) AS not_started
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       WHERE js.id = $1`,
      [jadwalId]
    );

    if (existingRes.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Jadwal sesi tidak ditemukan.' });
    }

    const jadwal = existingRes.rows[0];

    if (req.user.role === 'siswa') {
      if (jadwal.siswa_id !== req.user.id) {
        return res.status(403).json({
          status: 'error',
          message: 'Akses ditolak: Anda tidak berhak membatalkan jadwal milik Siswa lain.',
        });
      }
      if (!['Menunggu', 'Terjadwal'].includes(jadwal.status_sesi)) {
        return res.status(400).json({
          status: 'error',
          message: 'Jadwal dengan status saat ini tidak dapat dibatalkan.',
        });
      }
    } else if (req.user.role === 'tentor') {
      const profilRes = await pool.query('SELECT id FROM profil_tentor WHERE user_id = $1', [req.user.id]);
      if (profilRes.rows.length === 0 || jadwal.tentor_id !== profilRes.rows[0].id) {
        return res.status(403).json({
          status: 'error',
          message: 'Akses ditolak: Anda bukan Tentor pengampu jadwal ini.',
        });
      }
      if (jadwal.status_sesi !== 'Terjadwal') {
        return res.status(400).json({
          status: 'error',
          message: 'Tentor hanya dapat membatalkan sesi yang sudah berstatus Terjadwal.',
        });
      }
    }

    if (!jadwal.not_started) {
      return res.status(400).json({
        status: 'error',
        message: 'Jadwal tidak dapat dibatalkan karena waktu mulai sesi telah terlewati.',
      });
    }

    const updated = await pool.query(
      `UPDATE jadwal_sesi
       SET status_sesi = 'Dibatalkan'
       WHERE id = $1
       RETURNING id, program_id, siswa_id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal,
                 to_char(jam_mulai, 'HH24:MI') AS jam_mulai,
                 to_char(jam_selesai, 'HH24:MI') AS jam_selesai,
                 metode_belajar, status_sesi`,
      [jadwalId]
    );

    return res.status(200).json({
      status: 'success',
      message: 'Jadwal sesi berhasil dibatalkan.',
      data: updated.rows[0],
    });
  } catch (err) {
    console.error('Error batalJadwal:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat membatalkan jadwal sesi.',
    });
  }
}

/**
 * GET /api/jadwal/slot-terisi?tentor_id=...&tanggal=YYYY-MM-DD[&exclude_id=...]
 * Menampilkan rentang jam yang sudah terisi (aktif) pada tanggal & Tentor tertentu
 * tanpa membocorkan nama, email, atau ID Siswa lain (menjaga privasi & UX anti-bentrok REQ-16).
 */
async function getBookedSlots(req, res) {
  try {
    const tentorId = parseInt(req.query.tentor_id, 10);
    const tanggal = req.query.tanggal ? String(req.query.tanggal).trim() : '';
    const excludeId = req.query.exclude_id ? parseInt(req.query.exclude_id, 10) : null;

    if (!Number.isInteger(tentorId) || tentorId <= 0 || !DATE_REGEX.test(tanggal)) {
      return res.status(400).json({
        status: 'error',
        message: 'Parameter tentor_id dan tanggal (YYYY-MM-DD) wajib valid.',
      });
    }

    const params = [tentorId, tanggal];
    let excludeClause = '';
    if (Number.isInteger(excludeId) && excludeId > 0) {
      params.push(excludeId);
      excludeClause = `AND js.id <> $${params.length}`;
    }

    // Hanya kembalikan jam_mulai, jam_selesai, dan status_sesi (tanpa identitas Siswa lain)
    const result = await pool.query(
      `SELECT to_char(js.jam_mulai, 'HH24:MI') AS jam_mulai,
              to_char(js.jam_selesai, 'HH24:MI') AS jam_selesai,
              js.status_sesi
       FROM jadwal_sesi js
       JOIN program_bimbel pb ON pb.id = js.program_id
       WHERE pb.tentor_id = $1
         AND js.tanggal = $2::date
         AND (
           (js.status_sesi = 'Menunggu' AND (js.tanggal + js.jam_mulai) > (NOW() AT TIME ZONE 'Asia/Jakarta'))
           OR (js.status_sesi = 'Terjadwal' AND (js.tanggal + js.jam_selesai) > (NOW() AT TIME ZONE 'Asia/Jakarta'))
         )
         ${excludeClause}
       ORDER BY js.jam_mulai ASC`,
      params
    );

    return res.status(200).json({
      status: 'success',
      data: result.rows,
    });
  } catch (err) {
    console.error('Error getBookedSlots:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memuat slot jadwal Tentor.',
    });
  }
}

module.exports = {
  createJadwal,
  getJadwal,
  getBookedSlots,
  rescheduleJadwal,
  updateStatusJadwal,
  batalJadwal,
};
