// Rute profil akademik & ketersediaan mengajar (khusus peran Tentor)
const express = require('express');
const router = express.Router();
const { getProfilTentor, upsertProfilTentor } = require('../controllers/profilTentorController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

// Mengambil profil mengajar milik Tentor yang sedang login
router.get('/profil', authenticateToken, authorizeRole('tentor'), getProfilTentor);
// Membuat atau memperbarui (upsert) profil & ketersediaan Tentor
router.put('/profil', authenticateToken, authorizeRole('tentor'), upsertProfilTentor);

module.exports = router;
