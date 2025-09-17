import crypto from 'crypto';
import { verifyWebhookSignature, verifyTimestamp, validateWebhookEvent } from '../lib/webhook-utils.js';

describe('Webhook Utils', () => {
  const testSecret = 'test-webhook-secret';
  const testPayload = '{"event_id":"evt_123","type":"order.created","data":{"order_id":"ord_456","userId":"user_789","amount":1599}}';

  describe('verifyWebhookSignature', () => {
    test('should verify valid HMAC signature', () => {
      const signature = crypto
        .createHmac('sha256', testSecret)
        .update(testPayload, 'utf8')
        .digest('hex');

      expect(verifyWebhookSignature(testPayload, signature, testSecret)).toBe(true);
      expect(verifyWebhookSignature(testPayload, `sha256=${signature}`, testSecret)).toBe(true);
    });

    test('should reject invalid signature', () => {
      const invalidSignature = 'invalid-signature';
      expect(verifyWebhookSignature(testPayload, invalidSignature, testSecret)).toBe(false);
    });

    test('should reject missing signature', () => {
      expect(verifyWebhookSignature(testPayload, null, testSecret)).toBe(false);
      expect(verifyWebhookSignature(testPayload, undefined, testSecret)).toBe(false);
    });

    test('should reject signature with wrong secret', () => {
      const signature = crypto
        .createHmac('sha256', 'wrong-secret')
        .update(testPayload, 'utf8')
        .digest('hex');

      expect(verifyWebhookSignature(testPayload, signature, testSecret)).toBe(false);
    });

    test('should reject signature for different payload', () => {
      const signature = crypto
        .createHmac('sha256', testSecret)
        .update('different-payload', 'utf8')
        .digest('hex');

      expect(verifyWebhookSignature(testPayload, signature, testSecret)).toBe(false);
    });
  });

  describe('verifyTimestamp', () => {
    test('should accept current timestamp', () => {
      const currentTimestamp = Math.floor(Date.now() / 1000);
      expect(verifyTimestamp(currentTimestamp.toString())).toBe(true);
    });

    test('should accept timestamp within window', () => {
      const timestampWithinWindow = Math.floor(Date.now() / 1000) - 60; // 1 minute ago
      expect(verifyTimestamp(timestampWithinWindow.toString())).toBe(true);
    });

    test('should reject old timestamp', () => {
      const oldTimestamp = Math.floor(Date.now() / 1000) - 400; // 6+ minutes ago
      expect(verifyTimestamp(oldTimestamp.toString())).toBe(false);
    });

    test('should reject future timestamp', () => {
      const futureTimestamp = Math.floor(Date.now() / 1000) + 100;
      expect(verifyTimestamp(futureTimestamp.toString())).toBe(false);
    });

    test('should reject invalid timestamp format', () => {
      expect(verifyTimestamp('invalid')).toBe(false);
      expect(verifyTimestamp(null)).toBe(false);
      expect(verifyTimestamp(undefined)).toBe(false);
    });

    test('should respect custom max age', () => {
      const timestamp = Math.floor(Date.now() / 1000) - 120; // 2 minutes ago
      expect(verifyTimestamp(timestamp.toString(), 60)).toBe(false); // 1 minute window
      expect(verifyTimestamp(timestamp.toString(), 180)).toBe(true); // 3 minute window
    });
  });

  describe('validateWebhookEvent', () => {
    const validEvent = {
      event_id: 'evt_123',
      type: 'order.created',
      data: {
        order_id: 'ord_456',
        userId: 'user_789',
        amount: 1599
      }
    };

    test('should validate correct event', () => {
      const result = validateWebhookEvent(validEvent);
      expect(result.valid).toBe(true);
    });

    test('should reject null or undefined event', () => {
      expect(validateWebhookEvent(null).valid).toBe(false);
      expect(validateWebhookEvent(undefined).valid).toBe(false);
    });

    test('should reject event without event_id', () => {
      const event = { ...validEvent };
      delete event.event_id;
      const result = validateWebhookEvent(event);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('event_id');
    });

    test('should reject event with invalid type', () => {
      const event = { ...validEvent, type: 'invalid.type' };
      const result = validateWebhookEvent(event);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('event type');
    });

    test('should reject event without data', () => {
      const event = { ...validEvent };
      delete event.data;
      const result = validateWebhookEvent(event);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('event data');
    });

    test('should reject event with missing order_id', () => {
      const event = {
        ...validEvent,
        data: { ...validEvent.data }
      };
      delete event.data.order_id;
      const result = validateWebhookEvent(event);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('order_id');
    });

    test('should reject event with missing userId', () => {
      const event = {
        ...validEvent,
        data: { ...validEvent.data }
      };
      delete event.data.userId;
      const result = validateWebhookEvent(event);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('userId');
    });

    test('should reject event with invalid amount', () => {
      const event = {
        ...validEvent,
        data: { ...validEvent.data, amount: -100 }
      };
      const result = validateWebhookEvent(event);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('amount');
    });

    test('should reject event with non-numeric amount', () => {
      const event = {
        ...validEvent,
        data: { ...validEvent.data, amount: 'invalid' }
      };
      const result = validateWebhookEvent(event);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('amount');
    });
  });
});