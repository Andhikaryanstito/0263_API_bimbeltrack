require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./db');

// Helper untuk membuat tanggal format YYYY-MM-DD sesuai offset hari dari hari ini
function formatTanggalOffset(offsetHari) {
  const waktu = new Date();
  waktu.setDate(waktu.getDate() + offsetHari);
  const tahun = waktu.getFullYear();
  const bulan = String(waktu.getMonth() + 1).padStart(2, '0');
  const tanggal = String(waktu.getDate()).padStart(2, '0');
  return `${tahun}-${bulan}-${tanggal}`;
}

// Helper untuk memasukkan user jika email belum ada, lalu mengembalikan id user
async function pastikanUser(client, data, passwordHash) {
  const cek = await client.query('SELECT id FROM users WHERE email = $1', [data.email]);
  if (cek.rows.length > 0) {
    return cek.rows[0].id;
  }

  const hasil = await client.query(
    `INSERT INTO users (nama_lengkap, email, password_hash, role)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [data.nama_lengkap, data.email, passwordHash, data.role]
  );
  return hasil.rows[0].id;
}

// Helper untuk memastikan profil tentor tersedia bagi user tentor
async function pastikanProfilTentor(client, userId, profil) {
  const cek = await client.query('SELECT id FROM profil_tentor WHERE user_id = $1', [userId]);
  if (cek.rows.length > 0) {
    return cek.rows[0].id;
  }

  const hasil = await client.query(
    `INSERT INTO profil_tentor (user_id, gelar_akademik, keahlian_mapel, jadwal_ketersediaan, kontak_telepon)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      userId,
      profil.gelar_akademik,
      profil.keahlian_mapel,
      profil.jadwal_ketersediaan,
      profil.kontak_telepon,
    ]
  );
  return hasil.rows[0].id;
}

// Helper untuk memasukkan program bimbel jika kombinasi tentor dan nama program belum ada
async function pastikanProgram(client, tentorId, program) {
  const cek = await client.query(
    'SELECT id FROM program_bimbel WHERE tentor_id = $1 AND nama_program = $2',
    [tentorId, program.nama_program]
  );
  if (cek.rows.length > 0) {
    return cek.rows[0].id;
  }

  const hasil = await client.query(
    `INSERT INTO program_bimbel (tentor_id, nama_program, kategori_mapel, jenjang_pendidikan, deskripsi, jumlah_sesi, biaya)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      tentorId,
      program.nama_program,
      program.kategori_mapel,
      program.jenjang_pendidikan,
      program.deskripsi,
      program.jumlah_sesi,
      program.biaya,
    ]
  );
  return hasil.rows[0].id;
}

// Helper untuk memasukkan jadwal sesi contoh tanpa menduplikasi data saat seed dijalankan ulang
async function pastikanJadwal(client, jadwal) {
  const cek = await client.query(
    `SELECT id FROM jadwal_sesi
     WHERE program_id = $1
       AND siswa_id = $2
       AND jam_mulai = $3
       AND jam_selesai = $4
       AND metode_belajar = $5
       AND status_sesi = $6`,
    [
      jadwal.program_id,
      jadwal.siswa_id,
      jadwal.jam_mulai,
      jadwal.jam_selesai,
      jadwal.metode_belajar,
      jadwal.status_sesi,
    ]
  );
  if (cek.rows.length > 0) {
    return cek.rows[0].id;
  }

  const hasil = await client.query(
    `INSERT INTO jadwal_sesi (program_id, siswa_id, tanggal, jam_mulai, jam_selesai, metode_belajar, status_sesi)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      jadwal.program_id,
      jadwal.siswa_id,
      jadwal.tanggal,
      jadwal.jam_mulai,
      jadwal.jam_selesai,
      jadwal.metode_belajar,
      jadwal.status_sesi,
    ]
  );
  return hasil.rows[0].id;
}

// Helper untuk memasukkan catatan evaluasi sesuai aturan nilai (Hadir: 0-100, Izin/Alpa: NULL)
async function pastikanEvaluasi(client, jadwalSesiId, evaluasi) {
  await client.query(
    `INSERT INTO catatan_evaluasi (jadwal_sesi_id, status_kehadiran, nilai_latihan, catatan_evaluasi, tanggal_evaluasi)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (jadwal_sesi_id) DO NOTHING`,
    [
      jadwalSesiId,
      evaluasi.status_kehadiran,
      evaluasi.nilai_latihan,
      evaluasi.catatan_evaluasi,
      evaluasi.tanggal_evaluasi,
    ]
  );
}

// Fungsi utama untuk mengisi data uji awal secara aman (idempotent) dalam satu transaksi
async function jalankanSeed() {
  if (!process.env.DATABASE_URL) {
    console.error('Error: DATABASE_URL belum diisi pada file .env');
    process.exit(1);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Password dummy khusus untuk pengujian lokal
    const passwordPlain = 'bimbel123';
    const passwordHash = await bcrypt.hash(passwordPlain, 10);

    // 1. Akun uji Tentor dan Siswa
    const tentor1UserId = await pastikanUser(
      client,
      { nama_lengkap: 'Budi Santoso', email: 'tentor1@bimbeltrack.test', role: 'tentor' },
      passwordHash
    );
    const tentor2UserId = await pastikanUser(
      client,
      { nama_lengkap: 'Siti Rahmawati', email: 'tentor2@bimbeltrack.test', role: 'tentor' },
      passwordHash
    );
    const siswa1UserId = await pastikanUser(
      client,
      { nama_lengkap: 'Andhika Pratama', email: 'siswa1@bimbeltrack.test', role: 'siswa' },
      passwordHash
    );
    const siswa2UserId = await pastikanUser(
      client,
      { nama_lengkap: 'Nadia Putri', email: 'siswa2@bimbeltrack.test', role: 'siswa' },
      passwordHash
    );

    // 2. Profil masing-masing Tentor
    const tentor1Id = await pastikanProfilTentor(client, tentor1UserId, {
      gelar_akademik: 'S.Pd.',
      keahlian_mapel: 'Matematika & Fisika',
      jadwal_ketersediaan: 'Senin - Jumat, 15:00 - 20:00 WIB',
      kontak_telepon: '081234567801',
    });
    const tentor2Id = await pastikanProfilTentor(client, tentor2UserId, {
      gelar_akademik: 'S.Hum.',
      keahlian_mapel: 'Bahasa Inggris',
      jadwal_ketersediaan: 'Selasa - Sabtu, 14:00 - 19:00 WIB',
      kontak_telepon: '081234567802',
    });

    // 3. Program Bimbel contoh milik kedua Tentor
    const programMatId = await pastikanProgram(client, tentor1Id, {
      nama_program: 'Matematika Intensif SMA',
      kategori_mapel: 'Matematika',
      jenjang_pendidikan: 'SMA',
      deskripsi: 'Pendalaman aljabar, kalkulus dasar, dan latihan soal ujian sekolah.',
      jumlah_sesi: 12,
      biaya: 750000,
    });
    const programFisId = await pastikanProgram(client, tentor1Id, {
      nama_program: 'Fisika Dasar UTBK',
      kategori_mapel: 'Fisika',
      jenjang_pendidikan: 'SMA',
      deskripsi: 'Konsep mekanika, listrik dinamis, dan pembahasan soal tipe UTBK.',
      jumlah_sesi: 10,
      biaya: 650000,
    });
    const programEngId = await pastikanProgram(client, tentor2Id, {
      nama_program: 'Bahasa Inggris Conversation',
      kategori_mapel: 'Bahasa Inggris',
      jenjang_pendidikan: 'SMP',
      deskripsi: 'Latihan speaking, kosakata harian, dan reading comprehension.',
      jumlah_sesi: 8,
      biaya: 500000,
    });

    // 4. Jadwal sesi contoh lintas status (Selesai, Terjadwal, Menunggu)
    const jadwalSelesaiHadirId = await pastikanJadwal(client, {
      program_id: programMatId,
      siswa_id: siswa1UserId,
      tanggal: formatTanggalOffset(-5),
      jam_mulai: '16:00:00',
      jam_selesai: '17:30:00',
      metode_belajar: 'Online',
      status_sesi: 'Selesai',
    });
    const jadwalSelesaiIzinId = await pastikanJadwal(client, {
      program_id: programEngId,
      siswa_id: siswa1UserId,
      tanggal: formatTanggalOffset(-2),
      jam_mulai: '19:00:00',
      jam_selesai: '20:30:00',
      metode_belajar: 'Tatap Muka',
      status_sesi: 'Selesai',
    });
    await pastikanJadwal(client, {
      program_id: programMatId,
      siswa_id: siswa1UserId,
      tanggal: formatTanggalOffset(2),
      jam_mulai: '15:00:00',
      jam_selesai: '16:30:00',
      metode_belajar: 'Tatap Muka',
      status_sesi: 'Terjadwal',
    });
    await pastikanJadwal(client, {
      program_id: programFisId,
      siswa_id: siswa2UserId,
      tanggal: formatTanggalOffset(3),
      jam_mulai: '16:00:00',
      jam_selesai: '17:30:00',
      metode_belajar: 'Online',
      status_sesi: 'Menunggu',
    });

    // 5. Catatan evaluasi contoh (menguji aturan nilai Hadir 0-100 dan Izin NULL)
    await pastikanEvaluasi(client, jadwalSelesaiHadirId, {
      status_kehadiran: 'Hadir',
      nilai_latihan: 88,
      catatan_evaluasi: 'Memahami materi persamaan kuadrat dengan baik, tingkatkan ketelitian soal cerita.',
      tanggal_evaluasi: formatTanggalOffset(-5),
    });
    await pastikanEvaluasi(client, jadwalSelesaiIzinId, {
      status_kehadiran: 'Izin',
      nilai_latihan: null,
      catatan_evaluasi: 'Siswa izin karena kegiatan sekolah, materi dilanjutkan pada pertemuan berikutnya.',
      tanggal_evaluasi: formatTanggalOffset(-2),
    });

    await client.query('COMMIT');

    console.log('Seed data awal BimbelTrack berhasil diterapkan.');
    console.log('Akun uji lokal (password sama: bimbel123):');
    console.log('- Tentor 1 : tentor1@bimbeltrack.test');
    console.log('- Tentor 2 : tentor2@bimbeltrack.test');
    console.log('- Siswa 1  : siswa1@bimbeltrack.test');
    console.log('- Siswa 2  : siswa2@bimbeltrack.test');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Gagal menjalankan seed data:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

jalankanSeed();
