const express = require('express');
const router = express.Router();
const { getProfilTentor, upsertProfilTentor } = require('../controllers/profilTentorController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

router.get('/profil', authenticateToken, authorizeRole('tentor'), getProfilTentor);
router.put('/profil', authenticateToken, authorizeRole('tentor'), upsertProfilTentor);

module.exports = router;
