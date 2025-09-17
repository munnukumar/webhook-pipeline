import { getRedisClient } from '../lib/redis.js';

// Mock Redis
jest.mock('redis', () => ({
  createClient: jest.fn(() => ({
    connect: jest.fn(),
    disconnect: jest.fn(),
    on: jest.fn(),
    exists: jest.fn(),
    setEx: jest.fn(),
    get: jest.fn(),
    incr: jest.fn(),
    expire: jest.fn()
  }))
}));

describe('Idempotency', () => {
  let redis;
  let mockClient;

  beforeEach(() => {
    const { createClient } = require('redis');
    mockClient = createClient();
    redis = getRedisClient();
    redis.client = mockClient;
    redis.isConnected = true;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('event processing', () => {
    test('should detect already processed event', async () => {
      const eventId = 'evt_123';
      mockClient.exists.mockResolvedValue(1); // exists

      const isProcessed = await redis.isEventProcessed(eventId);

      expect(isProcessed).toBe(true);
      expect(mockClient.exists).toHaveBeenCalledWith(`processed:${eventId}`);
    });

    test('should detect new event', async () => {
      const eventId = 'evt_456';
      mockClient.exists.mockResolvedValue(0); // doesn't exist

      const isProcessed = await redis.isEventProcessed(eventId);

      expect(isProcessed).toBe(false);
      expect(mockClient.exists).toHaveBeenCalledWith(`processed:${eventId}`);
    });

    test('should mark event as processed with TTL', async () => {
      const eventId = 'evt_789';
      
      await redis.markEventProcessed(eventId);

      expect(mockClient.setEx).toHaveBeenCalledWith(`processed:${eventId}`, 86400, '1');
    });
  });

  describe('duplicate handling workflow', () => {
    test('should handle duplicate event correctly', async () => {
      const eventId = 'evt_duplicate';
      
      // First request - should be processed
      mockClient.exists.mockResolvedValueOnce(0); // not exists
      const firstCheck = await redis.isEventProcessed(eventId);
      expect(firstCheck).toBe(false);
      
      await redis.markEventProcessed(eventId);
      expect(mockClient.setEx).toHaveBeenCalledWith(`processed:${eventId}`, 86400, '1');
      
      // Second request - should be deduplicated
      mockClient.exists.mockResolvedValueOnce(1); // exists
      const secondCheck = await redis.isEventProcessed(eventId);
      expect(secondCheck).toBe(true);
    });

    test('should handle TTL expiration', async () => {
      const eventId = 'evt_expired';
      
      // Event was processed but TTL expired
      mockClient.exists.mockResolvedValue(0); // doesn't exist (expired)
      
      const isProcessed = await redis.isEventProcessed(eventId);
      expect(isProcessed).toBe(false); // Can be processed again after 24 hours
    });
  });
});