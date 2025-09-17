import { getRedisClient } from '../../../lib/redis.js';
import { 
  verifyWebhookSignature, 
  verifyTimestamp, 
  validateWebhookEvent,
  getClientIP
} from '../../../lib/webhook-utils.js';

// Helper function to get raw body
async function getRawBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => {
      resolve(body);
    });
    req.on('error', reject);
  });
}

export default async function handler(req, res) {
  const startTime = Date.now();

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let redis;
  try {
    redis = getRedisClient();
    await redis.connect();

    // Get client IP for rate limiting
    const clientIP = getClientIP(req);
    
    // Check rate limit
    const rateLimitResult = await redis.checkRateLimit(clientIP);
    if (!rateLimitResult.allowed) {
      await redis.incrementMetric('rate_limited');
      return res.status(429).json({ 
        error: 'Rate limit exceeded',
        retryAfter: rateLimitResult.resetTime - Math.floor(Date.now() / 1000)
      });
    }

    // Get raw body for signature verification
    const rawBody = await getRawBody(req);
    let event;
    
    try {
      event = JSON.parse(rawBody);
    } catch (error) {
      console.error('JSON parsing error:', error);
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    // Validate event structure
    const validation = validateWebhookEvent(event);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    // Verify timestamp
    const timestamp = req.headers['x-timestamp'];
    if (!verifyTimestamp(timestamp)) {
      return res.status(400).json({ error: 'Invalid or expired timestamp' });
    }

    // Verify HMAC signature
    const signature = req.headers['x-signature'];
    const webhookSecret = process.env.WEBHOOK_SECRET;
    
    if (!webhookSecret) {
      console.error('WEBHOOK_SECRET not configured in environment');
      return res.status(500).json({ error: 'Server configuration error' });
    }

    if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) {
      console.error('Signature verification failed:', {
        provided: signature,
        expected: 'computed from body',
        bodyLength: rawBody.length
      });
      return res.status(401).json({ error: 'Invalid signature' });
    }

    // Check idempotency
    const isProcessed = await redis.isEventProcessed(event.event_id);
    if (isProcessed) {
      await redis.incrementMetric('deduped');
      return res.status(200).json({ 
        message: 'Event already processed',
        event_id: event.event_id 
      });
    }

    // Mark as processed (idempotency)
    await redis.markEventProcessed(event.event_id);

    // Enqueue event
    const messageId = await redis.enqueueEvent('orders-stream', event);
    
    // Set initial status
    await redis.setEventStatus(event.event_id, 'queued');
    
    // Update metrics
    await redis.incrementMetric('received');

    // Calculate response time
    const responseTime = Date.now() - startTime;
    
    console.log(`Webhook processed: ${event.event_id} (${responseTime}ms) - Message ID: ${messageId}`);
    
    // Ensure fast response (≤300ms target)
    res.status(200).json({
      message: 'Event queued successfully',
      event_id: event.event_id,
      responseTime: `${responseTime}ms`
    });

  } catch (error) {
    console.error('Webhook processing error:', error);
    
    // More specific error handling
    if (error.message?.includes('Redis')) {
      return res.status(503).json({ error: 'Service temporarily unavailable' });
    }
    
    return res.status(500).json({ 
      error: 'Internal server error',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    // Ensure Redis connection is closed
    if (redis) {
      try {
        await redis.disconnect();
      } catch (e) {
          console.error('Error disconnecting Redis:', e);
      }
    }
  }
}

// Disable body parsing to get raw body for signature verification
export const config = {
  api: {
    bodyParser: false,
  },
};
