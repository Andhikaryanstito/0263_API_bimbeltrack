// Rute sumber data laporan PDF (khusus sesi berstatus Selesai per peran)
const express = require('express');
const router = express.Router();
const { getLaporanSiswa, getLaporanTentor } = require('../controllers/laporanController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

// Data ringkasan & riwayat perkembangan belajar PDF untuk Siswa
router.get('/siswa', authenticateToken, authorizeRole('siswa'), getLaporanSiswa);
// Data ringkasan & rekapitulasi kegiatan mengajar PDF untuk Tentor
router.get('/tentor', authenticateToken, authorizeRole('tentor'), getLaporanTentor);

module.exports = router;
