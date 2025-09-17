// worker.js
import { config } from 'dotenv';
import { getRedisClient } from './lib/redis.js';
import { getFCMService } from './lib/fcm.js';

// Load environment variables from .env
config();

// Production-ready webhook worker
class WebhookWorker {
  constructor() {
    this.redis = getRedisClient();
    this.fcm = getFCMService();
    this.isRunning = false;
    this.consumerName = `worker-${process.pid}-${Date.now()}`;
    this.consumerGroup = 'webhook-processors';
    this.streamName = 'orders-stream';
    this.pollInterval = 1000; // 1 second
  }

  async start() {
    console.log(` Starting webhook worker: ${this.consumerName}`);

    try {
      // Connect to Redis
      await this.redis.connect();
      this.isRunning = true;

      // Graceful shutdown handlers
      process.on('SIGTERM', () => this.shutdown());
      process.on('SIGINT', () => this.shutdown());
      process.on('uncaughtException', (error) => {
        console.error(' Uncaught exception:', error);
        this.shutdown();
      });
      process.on('unhandledRejection', (reason) => {
        console.error(' Unhandled rejection:', reason);
        this.shutdown();
      });

      console.log(' Worker started successfully');
      console.log(' Watching for events...');

      // Start the main processing loop
      await this.processLoop();

    } catch (error) {
      console.error(' Failed to start worker:', error.message);
      console.log(' Make sure Redis is running: docker run -d -p 6379:6379 redis:alpine');

      if (process.env.NODE_ENV !== 'test') {
        process.exit(1);
      } else {
        throw error; // allow tests to catch
      }
    }
  }

  async processLoop() {
    let consecutiveErrors = 0;

    while (this.isRunning) {
      try {
        // Consume events from Redis Stream
        const events = await this.redis.consumeEvents(
          this.streamName,
          this.consumerGroup,
          this.consumerName,
          5 // Process up to 5 events at once
        );

        if (events.length > 0) {
          console.log(` Processing ${events.length} event(s)...`);

          for (const event of events) {
            await this.processEvent(event);
          }

          consecutiveErrors = 0; // Reset error counter on success
        } else {
          await this.sleep(this.pollInterval);
        }

      } catch (error) {
        consecutiveErrors++;
        console.error(`Error in processing loop (${consecutiveErrors}):`, error.message);

        const delay = Math.min(5000 * Math.pow(2, consecutiveErrors - 1), 30000);
        await this.sleep(delay);

        if (consecutiveErrors >= 10) {
          console.error(' Too many consecutive errors, shutting down');
          await this.shutdown();
        }
      }
    }
  }


  async processEvent(event) {
    const startTime = Date.now();
    console.log(`⚡ Processing event: ${event.event_id}`);
  
    try {
      await this.redis.setEventStatus(event.event_id, 'processing');
    
      const deviceToken = await this.redis.getDeviceToken(event.data.userId);
    
      if (!deviceToken) {
        throw new Error('No FCM token for user');
      }
    
      const result = await this.fcm.sendOrderNotification(
        event.data.userId,
        event.data.order_id,
        deviceToken
      );
    
      await this.redis.setEventStatus(event.event_id, 'sent');
      await this.redis.acknowledgeMessage(this.streamName, this.consumerGroup, event.id);
      await this.redis.incrementMetric('sent');
    
    } catch (error) {
      await this.redis.setEventStatus(event.event_id, 'failed', error.message);
      await this.redis.incrementMetric('failed');
    
      const requeued = await this.redis.requeueWithRetry(this.streamName, event, error.message);
      await this.redis.acknowledgeMessage(this.streamName, this.consumerGroup, event.id);
    
      console.log(` Event ${event.event_id} failed: ${error.message}`);
    }
    
  }
  

  async shutdown() {
    console.log(' Shutting down worker...');
    this.isRunning = false;

    try {
      if (this.redis) {
        await this.redis.disconnect();
      }
      console.log('Worker shut down gracefully');
    } catch (error) {
      console.error(' Error during shutdown:', error);
    }

    if (process.env.NODE_ENV !== 'test') {
      process.exit(0);
    }
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Directly start the worker (only outside test)
if (process.env.NODE_ENV !== 'test') {
  const worker = new WebhookWorker();
  worker.start().catch(error => {
    console.error('Worker crashed:', error);
    process.exit(1);
  });
}

export default WebhookWorker;
