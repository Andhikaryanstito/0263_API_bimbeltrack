const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const SALT_ROUNDS = 10;
const EMAIL_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const NAMA_REGEX = /^[A-Za-z.']+(?: [A-Za-z.']+)*$/;
const PASSWORD_ALLOWED_REGEX = /^[\x21-\x7E]+$/;

// Helper untuk merapikan nama lengkap menjadi format Title Case
function formatTitleCase(text) {
  return text
    .split(' ')
    .filter(Boolean)
    .map((word) =>
      word
        .split(/([.'])/)
        .map((part) => {
          if (part === '.' || part === "'" || part.length === 0) return part;
          return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        })
        .join('')
    )
    .join(' ');
}

// Helper validasi format email ketat (tanpa spasi, titik ganda, emoji, atau simbol ilegal)
function validateEmailStrict(rawEmail) {
  if (typeof rawEmail !== 'string') {
    return { error: 'Alamat email wajib diisi.', email: '' };
  }
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) {
    return { error: 'Alamat email wajib diisi.', email: '' };
  }
  if (normalized.length > 100) {
    return { error: 'Alamat email maksimal 100 karakter.', email: '' };
  }
  if (/\s/.test(normalized) || normalized.includes('..') || !EMAIL_REGEX.test(normalized)) {
    return {
      error: 'Format email tidak valid. Hindari spasi, titik berurutan, emoji, atau simbol ilegal.',
      email: '',
    };
  }
  const [localPart, domainPart] = normalized.split('@');
  if (
    !localPart ||
    !domainPart ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    domainPart.startsWith('.') ||
    domainPart.endsWith('.') ||
    domainPart.startsWith('-') ||
    domainPart.endsWith('-')
  ) {
    return {
      error: 'Format email tidak valid. Periksa bagian sebelum dan sesudah tanda @.',
      email: '',
    };
  }
  return { error: null, email: normalized };
}

// Helper validasi nama lengkap (3-60 karakter, hanya huruf, spasi tunggal, titik, dan apostrof)
function validateNamaStrict(rawNama) {
  if (typeof rawNama !== 'string') {
    return { error: 'Nama lengkap wajib diisi.', nama: '' };
  }
  const trimmed = rawNama.trim();
  if (!trimmed) {
    return { error: 'Nama lengkap wajib diisi.', nama: '' };
  }
  if (trimmed.length < 3 || trimmed.length > 60) {
    return { error: 'Nama lengkap harus antara 3 sampai 60 karakter.', nama: '' };
  }
  if (trimmed.includes('..') || trimmed.includes("''") || !NAMA_REGEX.test(trimmed)) {
    return {
      error: "Nama lengkap hanya boleh berisi huruf, spasi tunggal, titik (.), dan apostrof (').",
      nama: '',
    };
  }
  const letterCount = (trimmed.match(/[A-Za-z]/g) || []).length;
  if (letterCount < 3) {
    return { error: 'Nama lengkap minimal mengandung 3 huruf.', nama: '' };
  }
  return { error: null, nama: formatTitleCase(trimmed) };
}

// Helper validasi kompleksitas kata sandi khusus saat registrasi akun baru
function validatePasswordRegister(password) {
  if (typeof password !== 'string' || password.length === 0) {
    return 'Kata sandi wajib diisi.';
  }
  if (/\s/.test(password)) {
    return 'Kata sandi tidak boleh mengandung spasi.';
  }
  if (password.length < 8) {
    return 'Kata sandi minimal 8 karakter.';
  }
  if (password.length > 72) {
    return 'Kata sandi maksimal 72 karakter.';
  }
  if (!PASSWORD_ALLOWED_REGEX.test(password)) {
    return 'Kata sandi tidak boleh mengandung emoji atau karakter khusus tidak valid.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Kata sandi wajib mengandung minimal 1 huruf kapital, 1 huruf kecil, dan 1 angka.';
  }
  return null;
}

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

    const namaCheck = validateNamaStrict(nama_lengkap);
    if (namaCheck.error) {
      return res.status(400).json({
        status: 'error',
        message: namaCheck.error,
      });
    }

    const emailCheck = validateEmailStrict(email);
    if (emailCheck.error) {
      return res.status(400).json({
        status: 'error',
        message: emailCheck.error,
      });
    }

    const passwordError = validatePasswordRegister(password);
    if (passwordError) {
      return res.status(400).json({
        status: 'error',
        message: passwordError,
      });
    }

    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [
      emailCheck.email,
    ]);
    if (existing.rows.length > 0) {
      return res.status(409).json({
        status: 'error',
        message: 'Email sudah terdaftar lintas peran. Gunakan email lain atau silakan login.',
      });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const result = await pool.query(
      `INSERT INTO users (nama_lengkap, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nama_lengkap, email, role, created_at`,
      [namaCheck.nama, emailCheck.email, passwordHash, role]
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

    const emailCheck = validateEmailStrict(email);
    if (emailCheck.error) {
      return res.status(400).json({
        status: 'error',
        message: emailCheck.error,
      });
    }

    const result = await pool.query(
      'SELECT id, nama_lengkap, email, password_hash, role FROM users WHERE LOWER(email) = $1',
      [emailCheck.email]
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
