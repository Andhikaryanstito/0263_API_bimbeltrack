// Rute presensi dan evaluasi hasil belajar (Create/Update khusus Tentor, Read sesuai peran)
const express = require('express');
const router = express.Router();
const {
  createEvaluasi,
  updateEvaluasi,
  getEvaluasi,
} = require('../controllers/evaluasiController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

// Create evaluasi pertama kali + ubah status sesi menjadi Selesai secara atomik
router.post('/', authenticateToken, authorizeRole('tentor'), createEvaluasi);
// Update presensi, nilai latihan, atau catatan pada sesi yang sudah Selesai
router.put('/:id', authenticateToken, authorizeRole('tentor'), updateEvaluasi);
// Read & Search riwayat evaluasi (Siswa baca-saja miliknya; Tentor sesi ajarnya)
router.get('/', authenticateToken, getEvaluasi);

module.exports = router;
