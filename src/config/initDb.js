require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

// Script bantu untuk membuat database bimbeltrack_db (jika belum ada)
// lalu menjalankan seluruh tabel pada src/config/schema.sql
async function initDatabase() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('Error: DATABASE_URL belum diisi pada file .env');
    process.exit(1);
  }

  const parsed = new URL(dbUrl);
  const targetDbName = parsed.pathname.replace(/^\//, '');
  if (!targetDbName) {
    console.error('Error: Nama database pada DATABASE_URL kosong.');
    process.exit(1);
  }

  // Langkah 1: Konek ke database bawaan 'postgres' untuk mengecek/membuat database target
  const adminUrl = new URL(dbUrl);
  adminUrl.pathname = '/postgres';

  const adminClient = new Client({ connectionString: adminUrl.toString() });
  try {
    await adminClient.connect();
    const existsRes = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [targetDbName]
    );
    if (existsRes.rows.length === 0) {
      await adminClient.query(`CREATE DATABASE "${targetDbName.replace(/"/g, '')}"`);
      console.log(`Database '${targetDbName}' berhasil dibuat.`);
    } else {
      console.log(`Database '${targetDbName}' sudah tersedia.`);
    }
  } finally {
    await adminClient.end();
  }

  // Langkah 2: Jalankan schema.sql pada database target untuk membuat 5 tabel inti
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  const appClient = new Client({ connectionString: dbUrl });
  try {
    await appClient.connect();
    await appClient.query(schemaSql);
    console.log('Skema 5 tabel PostgreSQL BimbelTrack berhasil diterapkan.');
  } finally {
    await appClient.end();
  }
}

initDatabase().catch((err) => {
  console.error('Gagal menginisialisasi database:', err.message);
  process.exit(1);
});
