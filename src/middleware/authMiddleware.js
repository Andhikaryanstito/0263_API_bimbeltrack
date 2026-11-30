const jwt = require('jsonwebtoken');

/**
 * Middleware untuk memverifikasi Access Token (JWT) pada header Authorization.
 * Sesuai SRS 5.3 (Security Requirements) dan AD-03 s.d. AD-13.
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      status: 'error',
      message: 'Token autentikasi tidak ditemukan. Silakan login terlebih dahulu.'
    });
  }

  jwt.verify(token, process.env.JWT_ACCESS_SECRET, (err, payload) => {
    if (err) {
      return res.status(401).json({
        status: 'error',
        message: 'Access Token tidak valid atau telah kedaluwarsa.'
      });
    }

    req.user = {
      id: payload.id,
      email: payload.email,
      role: payload.role
    };
    next();
  });
}

/**
 * Middleware Role-Based Access Control (RBAC) untuk memisahkan hak akses
 * peran 'siswa' dan 'tentor' (sesuai SRS REQ-4 & 5.3).
 */
function authorizeRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        status: 'error',
        message: 'Akses ditolak: peran akun tidak memiliki izin untuk fitur ini.'
      });
    }
    next();
  };
}

module.exports = {
  authenticateToken,
  authorizeRole
};
