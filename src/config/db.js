// Konfigurasi connection pool PostgreSQL berbasis variabel environment DATABASE_URL
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Mencatat error tak terduga pada koneksi idle pool agar mudah dilacak saat debug
pool.on('error', (err) => {
  console.error('Koneksi PostgreSQL bermasalah:', err);
});

module.exports = pool;