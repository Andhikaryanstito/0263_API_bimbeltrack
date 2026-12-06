require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const profilTentorRoutes = require('./routes/profilTentorRoutes');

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

app.listen(PORT, () => {
  console.log(`Server BimbelTrack API berjalan pada port ${PORT}`);
});
