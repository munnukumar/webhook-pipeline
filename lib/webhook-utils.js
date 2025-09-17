import crypto from 'crypto';

export function verifyWebhookSignature(body, signature, secret) {
  if (!signature || !body) {
    console.log('Missing signature, secret, or body');
    return false;
  }

  try {
    // Remove 'sha256=' prefix if present
    const cleanSignature = signature.replace(/^sha256=/, '');
    
    // Calculate HMAC of raw body
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body, 'utf8')
      .digest('hex');

    console.log('Signature verification:', {
      provided: cleanSignature,
      expected: expectedSignature,
      bodyLength: body.length
    });

    // Constant-time comparison to prevent timing attacks
    if (cleanSignature.length !== expectedSignature.length) {
      return false;
    }

    return crypto.timingSafeEqual(
      Buffer.from(cleanSignature, 'hex'),
      Buffer.from(expectedSignature, 'hex')
    );
  } catch (error) {
    console.error('Error in signature verification:', error);
    return false;
  }
}

export function verifyTimestamp(timestamp, maxAge = 300) {
  if (!timestamp) {
    console.log('Missing timestamp');
    return false;
  }

  try {
    const now = Math.floor(Date.now() / 1000);
    const requestTime = parseInt(timestamp);
    
    if (isNaN(requestTime)) {
      console.log('Invalid timestamp format:', timestamp);
      return false;
    }

    // Check if timestamp is within acceptable window (default 5 minutes)
    const age = now - requestTime;
    const isValid = age >= 0 && age <= maxAge;
    
    console.log('Timestamp verification:', {
      provided: requestTime,
      current: now,
      age: age,
      maxAge: maxAge,
      valid: isValid
    });
    
    return isValid;
  } catch (error) {
    console.error('Error in timestamp verification:', error);
    return false;
  }
}

export function validateWebhookEvent(event) {
  if (!event || typeof event !== 'object') {
    return { valid: false, error: 'Invalid event format' };
  }

  if (!event.event_id || typeof event.event_id !== 'string') {
    return { valid: false, error: 'Missing or invalid event_id' };
  }

  if (!event.type || event.type !== 'order.created') {
    return { valid: false, error: 'Missing or invalid event type' };
  }

  if (!event.data || typeof event.data !== 'object') {
    return { valid: false, error: 'Missing or invalid event data' };
  }

  const { data } = event;
  if (!data.order_id || typeof data.order_id !== 'string') {
    return { valid: false, error: 'Missing or invalid order_id' };
  }

  if (!data.userId || typeof data.userId !== 'string') {
    return { valid: false, error: 'Missing or invalid userId' };
  }

  if (typeof data.amount !== 'number' || data.amount <= 0) {
    return { valid: false, error: 'Missing or invalid amount' };
  }

  return { valid: true };
}

export function getClientIP(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const realIP = req.headers['x-real-ip'];
  const remoteAddress = req.connection?.remoteAddress || req.socket?.remoteAddress;
  
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  
  if (realIP) {
    return realIP;
  }
  
  if (remoteAddress) {
    return remoteAddress.replace(/^::ffff:/, '');
  }
  
  return 'unknown';
}