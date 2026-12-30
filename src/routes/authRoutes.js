// Rute autentikasi JWT: register, login, perbarui access token, dan logout
const express = require('express');
const router = express.Router();
const { register, login, refresh, logout } = require('../controllers/authController');
const { authenticateToken } = require('../middleware/authMiddleware');

// Publik: pendaftaran akun baru (Siswa/Tentor)
router.post('/register', register);
// Publik: login dan menerbitkan Access Token + Refresh Token
router.post('/login', login);
// Publik: tukar Refresh Token valid menjadi Access Token baru
router.post('/refresh', refresh);
// Terproteksi JWT: hapus Refresh Token dari DB saat pengguna keluar
router.post('/logout', authenticateToken, logout);

module.exports = router;
