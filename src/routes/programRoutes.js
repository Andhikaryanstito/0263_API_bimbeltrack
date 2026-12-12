const express = require('express');
const router = express.Router();
const {
  getPrograms,
  getProgramById,
  createProgram,
  updateProgram,
  deleteProgram,
} = require('../controllers/programController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

router.get('/', authenticateToken, getPrograms);
router.get('/:id', authenticateToken, getProgramById);
router.post('/', authenticateToken, authorizeRole('tentor'), createProgram);
router.put('/:id', authenticateToken, authorizeRole('tentor'), updateProgram);
router.delete('/:id', authenticateToken, authorizeRole('tentor'), deleteProgram);

module.exports = router;
