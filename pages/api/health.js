import { getRedisClient } from '../../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const redis = getRedisClient();
    await redis.connect();
    
    const isRedisHealthy = await redis.isHealthy();
    
    const health = {
      ok: isRedisHealthy,
      redis: isRedisHealthy ? 'up' : 'down',
      timestamp: Date.now(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      version: process.version
    };

    const statusCode = health.ok ? 200 : 503;
    res.status(statusCode).json(health);

  } catch (error) {
    console.error('Health check error:', error);
    res.status(503).json({
      ok: false,
      redis: 'down',
      timestamp: Date.now(),
      error: 'Health check failed'
    });
  }
}