const express = require('express');
const router = express.Router();
const {
  createJadwal,
  getJadwal,
  rescheduleJadwal,
  updateStatusJadwal,
  batalJadwal,
} = require('../controllers/jadwalController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

router.post('/', authenticateToken, authorizeRole('siswa'), createJadwal);
router.get('/', authenticateToken, getJadwal);
router.put('/:id', authenticateToken, authorizeRole('siswa'), rescheduleJadwal);
router.put('/:id/status', authenticateToken, authorizeRole('tentor'), updateStatusJadwal);
router.put('/:id/batal', authenticateToken, batalJadwal);

module.exports = router;
