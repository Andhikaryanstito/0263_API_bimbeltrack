const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const SALT_ROUNDS = 10;

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateTokens(user) {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
  };

  const accessToken = jwt.sign(payload, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  });

  const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  });

  return { accessToken, refreshToken };
}

/**
 * POST /api/auth/register
 * Registrasi akun mandiri sebagai 'siswa' atau 'tentor' (SRS REQ-1 & REQ-5).
 */
async function register(req, res) {
  try {
    const { nama_lengkap, email, password, role } = req.body;

    if (!nama_lengkap || !email || !password || !role) {
      return res.status(400).json({
        status: 'error',
        message: 'Nama lengkap, email, kata sandi, dan peran wajib diisi.',
      });
    }

    if (!['siswa', 'tentor'].includes(role)) {
      return res.status(400).json({
        status: 'error',
        message: "Peran tidak valid. Pilih 'siswa' atau 'tentor'.",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        status: 'error',
        message: 'Kata sandi minimal 6 karakter.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({
        status: 'error',
        message: 'Email sudah terdaftar. Gunakan email lain atau silakan login.',
      });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const result = await pool.query(
      `INSERT INTO users (nama_lengkap, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nama_lengkap, email, role, created_at`,
      [nama_lengkap.trim(), normalizedEmail, passwordHash, role]
    );

    return res.status(201).json({
      status: 'success',
      message: 'Registrasi akun berhasil.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Error register:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat mendaftarkan akun.',
    });
  }
}

/**
 * POST /api/auth/login
 * Login dengan email & sandi, menerbitkan Access Token + Refresh Token (SRS REQ-2).
 */
async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Email dan kata sandi wajib diisi.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const result = await pool.query(
      'SELECT id, nama_lengkap, email, password_hash, role FROM users WHERE email = $1',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        status: 'error',
        message: 'Kombinasi email dan kata sandi tidak cocok.',
      });
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        status: 'error',
        message: 'Kombinasi email dan kata sandi tidak cocok.',
      });
    }

    const { accessToken, refreshToken } = generateTokens(user);
    const refreshTokenHash = hashRefreshToken(refreshToken);

    await pool.query('UPDATE users SET refresh_token = $1 WHERE id = $2', [
      refreshTokenHash,
      user.id,
    ]);

    return res.status(200).json({
      status: 'success',
      message: 'Login berhasil.',
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          nama_lengkap: user.nama_lengkap,
          email: user.email,
          role: user.role,
        },
      },
    });
  } catch (err) {
    console.error('Error login:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memproses login.',
    });
  }
}

/**
 * POST /api/auth/refresh
 * Memperbarui Access Token menggunakan Refresh Token yang cocok dengan hash di DB (SRS REQ-3).
 */
async function refresh(req, res) {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        status: 'error',
        message: 'Refresh Token wajib disertakan.',
      });
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch (_err) {
      return res.status(401).json({
        status: 'error',
        message: 'Refresh Token tidak valid atau telah kedaluwarsa. Silakan login kembali.',
      });
    }

    const result = await pool.query(
      'SELECT id, nama_lengkap, email, role, refresh_token FROM users WHERE id = $1',
      [payload.id]
    );

    if (result.rows.length === 0 || !result.rows[0].refresh_token) {
      return res.status(401).json({
        status: 'error',
        message: 'Sesi tidak ditemukan. Silakan login kembali.',
      });
    }

    const user = result.rows[0];
    const incomingHash = hashRefreshToken(refreshToken);
    const isTokenMatch =
      incomingHash.length === user.refresh_token.length &&
      crypto.timingSafeEqual(Buffer.from(incomingHash), Buffer.from(user.refresh_token));
    if (!isTokenMatch) {
      return res.status(401).json({
        status: 'error',
        message: 'Refresh Token tidak cocok dengan sesi aktif.',
      });
    }

    const newAccessToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' }
    );

    return res.status(200).json({
      status: 'success',
      message: 'Access Token berhasil diperbarui.',
      data: {
        accessToken: newAccessToken,
      },
    });
  } catch (err) {
    console.error('Error refresh token:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat memperbarui token.',
    });
  }
}

/**
 * POST /api/auth/logout
 * Menghapus hash Refresh Token tersimpan agar sesi tidak dapat diperpanjang kembali.
 */
async function logout(req, res) {
  try {
    await pool.query('UPDATE users SET refresh_token = NULL WHERE id = $1', [req.user.id]);

    return res.status(200).json({
      status: 'success',
      message: 'Logout berhasil.',
    });
  } catch (err) {
    console.error('Error logout:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat logout.',
    });
  }
}

module.exports = {
  register,
  login,
  refresh,
  logout,
};
