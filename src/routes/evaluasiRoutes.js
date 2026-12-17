const express = require('express');
const router = express.Router();
const {
  createEvaluasi,
  updateEvaluasi,
  getEvaluasi,
} = require('../controllers/evaluasiController');
const { authenticateToken, authorizeRole } = require('../middleware/authMiddleware');

router.post('/', authenticateToken, authorizeRole('tentor'), createEvaluasi);
router.put('/:id', authenticateToken, authorizeRole('tentor'), updateEvaluasi);
router.get('/', authenticateToken, getEvaluasi);

module.exports = router;
