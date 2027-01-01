// Rute CRUDS katalog Program Bimbel (baca untuk semua, ubah/hapus khusus Tentor pemilik)
const express = require('express');
const router = express.Router();
const {
  getPrograms,
  getMyPrograms,
  getProgramById,
  createProgram,
  updateProgram,
  deleteProgram,
} = require('../controllers/programController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

// Read & Search katalog program (?q= dan ?mine=true)
router.get('/', authenticateToken, getPrograms);
// Read daftar program milik Tentor yang sedang login (selaras SRS Activity Diagram B.2.7)
router.get('/me', authenticateToken, authorizeRole('tentor'), getMyPrograms);
// Read detail program beserta profil Tentor pengampu
router.get('/:id', authenticateToken, getProgramById);
// Create program baru (khusus Tentor yang sudah melengkapi profil)
router.post('/', authenticateToken, authorizeRole('tentor'), createProgram);
// Update program milik sendiri
router.put('/:id', authenticateToken, authorizeRole('tentor'), updateProgram);
// Delete program (ditolak oleh ON DELETE RESTRICT bila masih terikat jadwal)
router.delete('/:id', authenticateToken, authorizeRole('tentor'), deleteProgram);

module.exports = router;
