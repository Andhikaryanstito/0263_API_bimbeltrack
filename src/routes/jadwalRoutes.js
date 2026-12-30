// Rute manajemen jadwal sesi 1-on-1 dengan transaksi anti-bentrok & validasi ketersediaan Tentor
const express = require('express');
const router = express.Router();
const {
  createJadwal,
  getJadwal,
  getBookedSlots,
  rescheduleJadwal,
  updateStatusJadwal,
  batalJadwal,
} = require('../controllers/jadwalController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

// Read slot jam terisi milik Tentor pada tanggal tertentu (aman privasi: tanpa identitas Siswa lain)
router.get('/slot-terisi', authenticateToken, getBookedSlots);
// Create: Siswa mengajukan booking jadwal baru (status awal: Menunggu)
router.post('/', authenticateToken, authorizeRole('siswa'), createJadwal);
// Read & Search: Siswa melihat miliknya; Tentor melihat jadwal masuk programnya (?q=)
router.get('/', authenticateToken, getJadwal);
// Update (reschedule): Siswa mengubah waktu/metode (status kembali Menunggu)
router.put('/:id', authenticateToken, authorizeRole('siswa'), rescheduleJadwal);
// Konfirmasi: Tentor menyetujui (Terjadwal) atau menolak (Ditolak) dengan cek ulang bentrok
router.put('/:id/status', authenticateToken, authorizeRole('tentor'), updateStatusJadwal);
// Soft-cancel: Siswa atau Tentor membatalkan sesi aktif (status menjadi Dibatalkan)
router.put('/:id/batal', authenticateToken, batalJadwal);

module.exports = router;
