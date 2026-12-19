require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const profilTentorRoutes = require('./routes/profilTentorRoutes');
const programRoutes = require('./routes/programRoutes');
const jadwalRoutes = require('./routes/jadwalRoutes');
const evaluasiRoutes = require('./routes/evaluasiRoutes');
const laporanRoutes = require('./routes/laporanRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Endpoint pemeriksaan status dasar server API
app.get('/', (req, res) => {
  res.json({
    status: 'success',
    message: 'BimbelTrack REST API aktif',
  });
});

// Pendaftaran rute REST API
app.use('/api/auth', authRoutes);
app.use('/api/tentor', profilTentorRoutes);
app.use('/api/programs', programRoutes);
app.use('/api/jadwal', jadwalRoutes);
app.use('/api/evaluasi', evaluasiRoutes);
app.use('/api/laporan', laporanRoutes);

// Penanganan endpoint tidak ditemukan (404)
app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`,
  });
});

// Global error handler agar server tidak berhenti mendadak saat ada error JSON/tak terduga
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      status: 'error',
      message: 'Format body JSON tidak valid.',
    });
  }
  console.error('Unhandled server error:', err);
  return res.status(500).json({
    status: 'error',
    message: 'Terjadi kesalahan internal pada server.',
  });
});

app.listen(PORT, () => {
  console.log(`Server BimbelTrack API berjalan pada port ${PORT}`);
});
