const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');
const { officialSchedules } = require('./data/schedules');

let pool;

function hasDatabase() {
  return Boolean(process.env.DATABASE_URL);
}

function getPool() {
  if (!hasDatabase()) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
      max: Number(process.env.DATABASE_POOL_MAX || 10),
      connectionTimeoutMillis: 8000,
    });
  }
  return pool;
}

async function query(text, params = []) {
  const db = getPool();
  if (!db) throw new Error('DATABASE_URL não configurada');
  return db.query(text, params);
}

async function withTransaction(callback) {
  const db = getPool();
  if (!db) throw new Error('DATABASE_URL não configurada');
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function migrate() {
  const schema = await fs.readFile(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
  await query(schema);
}

async function seedSchedules() {
  for (const schedule of officialSchedules) {
    await query(
      `INSERT INTO schedules (id, code, course_name, start_date, end_date, start_time, end_time, min_students, capacity, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (code) DO NOTHING`,
      [
        schedule.id || schedule.code,
        schedule.code,
        schedule.courseName,
        schedule.startDate,
        schedule.endDate,
        schedule.startTime,
        schedule.endTime,
        schedule.minStudents,
        schedule.capacity,
        schedule.status,
      ],
    );
  }
}

async function closeDatabase() {
  if (pool) await pool.end();
}

module.exports = { closeDatabase, getPool, hasDatabase, migrate, query, seedSchedules, withTransaction };
