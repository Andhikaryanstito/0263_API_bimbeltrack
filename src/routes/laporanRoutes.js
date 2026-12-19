const express = require('express');
const router = express.Router();
const { getLaporanSiswa, getLaporanTentor } = require('../controllers/laporanController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

router.get('/siswa', authenticateToken, authorizeRole('siswa'), getLaporanSiswa);
router.get('/tentor', authenticateToken, authorizeRole('tentor'), getLaporanTentor);

module.exports = router;
