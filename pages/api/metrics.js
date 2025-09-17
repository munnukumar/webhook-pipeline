import { getRedisClient } from '../../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const redis = getRedisClient();
    await redis.connect();
    
    const metrics = await redis.getMetrics();
    
    // Add calculated metrics
    const total = metrics.received + metrics.deduped;
    const successRate = total > 0 ? (metrics.sent / total * 100).toFixed(2) : 0;
    const failureRate = total > 0 ? (metrics.failed / total * 100).toFixed(2) : 0;
    
    const response = {
      ...metrics,
      total,
      successRate: parseFloat(successRate),
      failureRate: parseFloat(failureRate),
      timestamp: Date.now()
    };

    res.status(200).json(response);

  } catch (error) {
    console.error('Metrics error:', error);
    res.status(500).json({ error: 'Failed to fetch metrics' });
  }
}