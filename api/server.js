const express = require('express');
const redis = require('redis');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

// Connect to Redis
const redisClient = redis.createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
redisClient.connect().catch(console.error);

// Connect to PostgreSQL
const dbPool = new Pool({ connectionString: process.env.DATABASE_URL });

// Create table if not exists
const initDb = async () => {
  const query = `
    CREATE TABLE IF NOT EXISTS tasks (
      id SERIAL PRIMARY KEY,
      description TEXT NOT NULL,
      scheduled_time TIMESTAMP NOT NULL,
      status VARCHAR(50) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;
  await dbPool.query(query);
  console.log('Database initialized');
};
initDb();

// API Endpoint: Submit a new task
app.post('/tasks', async (req, res) => {
  const { description, scheduled_time } = req.body;

  try {
    // 1. Save task to database
    const dbResult = await dbPool.query(
      'INSERT INTO tasks (description, scheduled_time) VALUES ($1, $2) RETURNING *',
      [description, scheduled_time]
    );
    const newTask = dbResult.rows[0];

    // 2. Calculate delay
    const scheduledTime = new Date(scheduled_time).getTime();
    const now = Date.now();
    const delay = Math.max(0, scheduledTime - now);

    // 3. Push task to Redis
    await redisClient.zAdd('scheduled_tasks', { score: scheduledTime, value: newTask.id.toString() });

    console.log(`Task ${newTask.id} scheduled to run in ${delay}ms`);
    res.status(201).json({ message: 'Task scheduled successfully', task: newTask });

  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to schedule task' });
  }
});

// API Endpoint: Get all tasks
app.get('/tasks', async (req, res) => {
  try {
    const result = await dbPool.query('SELECT * FROM tasks ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API Server running on port ${PORT}`));