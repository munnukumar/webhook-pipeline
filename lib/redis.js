import { createClient } from 'redis';

class RedisService {
  constructor() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.client = createClient({ url: redisUrl });
    this.isConnected = false;
    
    this.client.on('error', (err) => {
      console.error('Redis error:', err);
      this.isConnected = false;
    });

    this.client.on('connect', () => {
      console.log('Redis connected');
      this.isConnected = true;
    });
  }

  async connect() {
    if (!this.isConnected) {
      await this.client.connect();
    }
  }

  async disconnect() {
    if (this.isConnected) {
      await this.client.disconnect();
      this.isConnected = false;
    }
  }

  async isHealthy() {
    try {
      await this.client.ping();
      return true;
    } catch {
      return false;
    }
  }

  // Idempotency check
  async isEventProcessed(eventId) {
    const exists = await this.client.exists(`processed:${eventId}`);
    return exists === 1;
  }

  async markEventProcessed(eventId) {
    // Set with 24-hour expiration
    await this.client.setEx(`processed:${eventId}`, 86400, '1');
  }

  // Rate limiting - FIXED VERSION
  async checkRateLimit(ip) {
    const key = `rate_limit:${ip}`;
    const windowSize = 10; // 10 seconds
    const limit = 10; // 10 requests per window
    const now = Math.floor(Date.now() / 1000);
    const window = Math.floor(now / windowSize) * windowSize;
    const windowKey = `${key}:${window}`;
    
    try {
      const count = await this.client.incr(windowKey);
      if (count === 1) {
        await this.client.expire(windowKey, windowSize);
      }
      
      return {
        allowed: count <= limit,
        count: count,
        limit: limit,
        resetTime: window + windowSize
      };
    } catch (error) {
      console.error('Rate limit check error:', error);
      // If Redis fails, allow the request
      return {
        allowed: true,
        count: 0,
        limit: limit,
        resetTime: now + windowSize
      };
    }
  }

  // Queue operations using Redis Streams - FIXED VERSION
  async enqueueEvent(streamName, event) {
    const eventData = {
      event_id: event.event_id,
      type: event.type,
      data: JSON.stringify(event.data),
      timestamp: Date.now().toString(),
      retryCount: '0'
    };
    
    try {
      const id = await this.client.xAdd(streamName, '*', eventData);
      console.log(`Event enqueued to ${streamName}:`, id);
      return id;
    } catch (error) {
      console.error('Error enqueueing event:', error);
      throw error;
    }
  }

  async consumeEvents(streamName, consumerGroup, consumerName, count = 1) {
    try {
      // Create consumer group if it doesn't exist
      try {
        await this.client.xGroupCreate(streamName, consumerGroup, '0', { MKSTREAM: true });
        console.log(`Created consumer group ${consumerGroup} for stream ${streamName}`);
      } catch (err) {
        // Group might already exist, ignore error
        if (!err.message.includes('BUSYGROUP')) {
          console.error('Error creating consumer group:', err);
          throw err;
        }
      }

      // Read messages
      const messages = await this.client.xReadGroup(
        consumerGroup,
        consumerName,
        { key: streamName, id: '>' },
        { COUNT: count, BLOCK: 1000 }
      );

      if (!messages || messages.length === 0) {
        return [];
      }

      return messages[0].messages.map(msg => ({
        id: msg.id,
        event_id: msg.message.event_id,
        type: msg.message.type,
        data: JSON.parse(msg.message.data),
        timestamp: parseInt(msg.message.timestamp),
        retryCount: parseInt(msg.message.retryCount || '0')
      }));
    } catch (error) {
      console.error('Error consuming events:', error);
      return [];
    }
  }

  async acknowledgeMessage(streamName, consumerGroup, messageId) {
    try {
      await this.client.xAck(streamName, consumerGroup, messageId);
    } catch (error) {
      console.error('Error acknowledging message:', error);
    }
  }

 
  async requeueWithRetry(streamName, event, error) {
    const retryCount = (event.retryCount || 0) + 1;
    const maxRetries = 3;
    
    if (retryCount >= maxRetries) {
      // Move to DLQ
      await this.moveToDLQ(event, error);
      return false;
    }

    // Calculate backoff delay (1s -> 4s -> 10s)
    const delays = [1000, 4000, 10000];
    const delay = delays[Math.min(retryCount - 1, delays.length - 1)];
    
    setTimeout(async () => {
      const eventData = {
        event_id: event.event_id,
        type: event.type,
        data: JSON.stringify(event.data),
        timestamp: Date.now().toString(),
        retryCount: retryCount.toString(),
        lastError: error
      };
      
      try {
        await this.client.xAdd(streamName, '*', eventData);
      } catch (err) {
        console.error('Error requeuing event:', err);
      }
    }, delay);
    
    return true;
  }

  async moveToDLQ(event, error) {
    const dlqData = {
      event_id: event.event_id,
      type: event.type,
      data: JSON.stringify(event.data),
      timestamp: event.timestamp?.toString() || Date.now().toString(),
      retryCount: (event.retryCount || 0).toString(),
      lastError: error,
      dlqTimestamp: Date.now().toString()
    };
    
    try {
      await this.client.xAdd('orders-dlq', '*', dlqData);
      await this.incrementMetric('dlq');
    } catch (error) {
      console.error('Error moving to DLQ:', error);
    }
  }

  // FCM token management
  async getDeviceToken(userId) {
    try {
      return await this.client.get(`fcm:token:${userId}`);
    } catch (error) {
      console.error('Error getting device token:', error);
      return null;
    }
  }

  async setDeviceToken(userId, token) {
    try {
      await this.client.set(`fcm:token:${userId}`, token);
    } catch (error) {
      console.error('Error setting device token:', error);
    }
  }

  // Event status tracking
  async setEventStatus(eventId, status, error = null) {
    try {
      const statusData = {
        status,
        timestamp: Date.now().toString(),
        ...(error && { error })
      };
      await this.client.hSet(`event_status:${eventId}`, statusData);
      await this.client.expire(`event_status:${eventId}`, 86400); // 24 hours
    } catch (err) {
      console.error('Error setting event status:', err);
    }
  }

  async getEventStatus(eventId) {
    try {
      const data = await this.client.hGetAll(`event_status:${eventId}`);
      if (Object.keys(data).length === 0) return null;
      
      return {
        status: data.status,
        timestamp: parseInt(data.timestamp),
        error: data.error || null
      };
    } catch (error) {
      console.error('Error getting event status:', error);
      return null;
    }
  }

  // Metrics
  async incrementMetric(metric) {
    try {
      await this.client.incr(`metrics:${metric}`);
    } catch (error) {
      console.error('Error incrementing metric:', error);
    }
  }

  async getMetrics() {
    try {
      const metrics = ['received', 'deduped', 'sent', 'failed', 'dlq'];
      const values = await Promise.all(
        metrics.map(metric => this.client.get(`metrics:${metric}`))
      );
      
      const result = {};
      metrics.forEach((metric, index) => {
        result[metric] = parseInt(values[index]) || 0;
      });
      
      return result;
    } catch (error) {
      console.error('Error getting metrics:', error);
      return { received: 0, deduped: 0, sent: 0, failed: 0, dlq: 0 };
    }
  }

  // Get recent events for dashboard - FIXED VERSION
  async getRecentEvents(limit = 20) {
    try {
      const allEvents = [];
      
      // Get from main stream (most recent events)
      try {
        const mainEvents = await this.client.xRevRange('orders-stream', '+', '-', { COUNT: Math.floor(limit * 1.5) });
        
        for (const event of mainEvents) {
          const eventData = {
            event_id: event.message.event_id,
            status: 'queued',
            timestamp: parseInt(event.message.timestamp),
            retryCount: parseInt(event.message.retryCount || '0'),
            data: JSON.parse(event.message.data),
            lastError: event.message.lastError || null
          };
          
          // Check if event has status update
          const statusUpdate = await this.getEventStatus(event.message.event_id);
          if (statusUpdate) {
            eventData.status = statusUpdate.status;
            if (statusUpdate.error) {
              eventData.lastError = statusUpdate.error;
            }
          }
          
          allEvents.push(eventData);
        }
      } catch (error) {
        if (!error.message.includes('no such key')) {
          console.error('Error reading main stream:', error);
        }
      }
      
      // Get from DLQ
      try {
        const dlqEvents = await this.client.xRevRange('orders-dlq', '+', '-', { COUNT: Math.floor(limit * 0.5) });
        
        for (const event of dlqEvents) {
          allEvents.push({
            event_id: event.message.event_id,
            status: 'failed',
            timestamp: parseInt(event.message.timestamp),
            retryCount: parseInt(event.message.retryCount || '0'),
            data: JSON.parse(event.message.data),
            lastError: event.message.lastError
          });
        }
      } catch (error) {
        if (!error.message.includes('no such key')) {
          console.error('Error reading DLQ stream:', error);
        }
      }
      
      // If no events found, create some sample data for testing
      if (allEvents.length === 0) {
        console.log('No events found in streams, this is normal for a new installation');
      }
      
      // Sort by timestamp and return top events
      return allEvents
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, limit);
        
    } catch (error) {
      console.error('Error getting recent events:', error);
      return [];
    }
  }

  // Replay failed event
  async replayEvent(eventId) {
    try {
      // Find event in DLQ
      const dlqEvents = await this.client.xRange('orders-dlq', '-', '+');
      const eventToReplay = dlqEvents.find(e => e.message.event_id === eventId);
      
      if (!eventToReplay) {
        throw new Error('Event not found in DLQ');
      }
      
      // Re-enqueue with reset retry count
      const eventData = {
        event_id: eventToReplay.message.event_id,
        type: eventToReplay.message.type,
        data: eventToReplay.message.data,
        timestamp: Date.now().toString(),
        retryCount: '0'
      };
      
      await this.client.xAdd('orders-stream', '*', eventData);
      
      // Update status
      await this.setEventStatus(eventId, 'queued');
      
      return true;
    } catch (error) {
      console.error('Error replaying event:', error);
      return false;
    }
  }
}

// Singleton instance
let redisInstance = null;

export function getRedisClient() {
  if (!redisInstance) {
    redisInstance = new RedisService();
  }
  return redisInstance;
}

export default RedisService;
