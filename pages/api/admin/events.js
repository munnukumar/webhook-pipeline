import { getRedisClient } from '../../../lib/redis.js';

export default async function handler(req, res) {
  try {
    const redis = getRedisClient();
    await redis.connect();

    if (req.method === 'GET') {
      const { search, limit = 20 } = req.query;
      
      let events = await redis.getRecentEvents(parseInt(limit));
      
      // Filter by event_id if search provided
      if (search) {
        events = events.filter(event => 
          event.event_id.toLowerCase().includes(search.toLowerCase())
        );
      }
      
      return res.status(200).json({
        events,
        total: events.length,
        timestamp: Date.now()
      });
    }

    if (req.method === 'POST') {
      const { action, event_id } = req.body;
      
      if (action === 'replay' && event_id) {
        const success = await redis.replayEvent(event_id);
        
        if (success) {
          return res.status(200).json({
            message: 'Event replayed successfully',
            event_id
          });
        } else {
          return res.status(404).json({
            error: 'Event not found or replay failed',
            event_id
          });
        }
      }
      
      return res.status(400).json({ error: 'Invalid action or missing event_id' });
    }

    res.status(405).json({ error: 'Method not allowed' });

  } catch (error) {
    console.error('Events API error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}