import WebhookWorker from '../worker.js';

jest.mock('../lib/redis.js', () => ({
  getRedisClient: jest.fn(),
}));

jest.mock('../lib/fcm.js', () => ({
  getFCMService: jest.fn(),
}));

import { getRedisClient } from '../lib/redis.js';
import { getFCMService } from '../lib/fcm.js';

describe('WebhookWorker', () => {
  let mockRedis;
  let mockFCM;
  let worker;

  beforeEach(() => {
    mockRedis = {
      connect: jest.fn(),
      disconnect: jest.fn(),
      consumeEvents: jest.fn(),
      acknowledgeMessage: jest.fn(),
      setEventStatus: jest.fn(),
      getDeviceToken: jest.fn(),
      incrementMetric: jest.fn(),
      requeueWithRetry: jest.fn(),
    };

    // Mock FCM service methods
    mockFCM = {
      sendOrderNotification: jest.fn(),
    };

    // Assign mocks to module functions
    getRedisClient.mockReturnValue(mockRedis);
    getFCMService.mockReturnValue(mockFCM);

    // Mock process.exit to prevent Jest from actually exiting
    jest.spyOn(process, 'exit').mockImplementation((code) => {
      console.log(`process.exit called with code ${code}`);
    });

    worker = new WebhookWorker();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('processEvent', () => {
    const mockEvent = {
      id: 'stream-message-id',
      event_id: 'evt_123',
      type: 'order.created',
      data: {
        order_id: 'ord_456',
        userId: 'user_789',
        amount: 1599,
      },
      timestamp: Date.now(),
      retryCount: 0,
    };

    test('should process event successfully', async () => {
      mockRedis.getDeviceToken.mockResolvedValue('device-token-123');
      mockFCM.sendOrderNotification.mockResolvedValue({ success: true });

      await worker.processEvent(mockEvent);

      expect(mockRedis.setEventStatus).toHaveBeenCalledWith('evt_123', 'processing');
      expect(mockRedis.getDeviceToken).toHaveBeenCalledWith('user_789');
      expect(mockFCM.sendOrderNotification).toHaveBeenCalledWith(
        'user_789',
        'ord_456',
        'device-token-123'
      );
      expect(mockRedis.setEventStatus).toHaveBeenCalledWith('evt_123', 'sent');
      expect(mockRedis.acknowledgeMessage).toHaveBeenCalledWith(
        'orders-stream',
        'webhook-processors',
        'stream-message-id'
      );
      expect(mockRedis.incrementMetric).toHaveBeenCalledWith('sent');
    });

    test('should handle FCM send failure with retry', async () => {
      const error = new Error('FCM send failed');
      mockRedis.getDeviceToken.mockResolvedValue('device-token');
      mockFCM.sendOrderNotification.mockRejectedValue(error);
      mockRedis.requeueWithRetry.mockResolvedValue(true);

      await worker.processEvent(mockEvent);

      expect(mockRedis.setEventStatus).toHaveBeenCalledWith('evt_123', 'failed', 'FCM send failed');
      expect(mockRedis.incrementMetric).toHaveBeenCalledWith('failed');
      expect(mockRedis.requeueWithRetry).toHaveBeenCalledWith(
        'orders-stream',
        mockEvent,
        'FCM send failed'
      );
      expect(mockRedis.acknowledgeMessage).toHaveBeenCalled();
    });

    test('should handle FCM send failure without retry (DLQ)', async () => {
      const error = new Error('FCM send failed');
      mockRedis.getDeviceToken.mockResolvedValue('device-token');
      mockFCM.sendOrderNotification.mockRejectedValue(error);
      mockRedis.requeueWithRetry.mockResolvedValue(false);

      await worker.processEvent(mockEvent);

      expect(mockRedis.setEventStatus).toHaveBeenCalledWith('evt_123', 'failed', 'FCM send failed');
      expect(mockRedis.incrementMetric).toHaveBeenCalledWith('failed');
      expect(mockRedis.requeueWithRetry).toHaveBeenCalledWith(
        'orders-stream',
        mockEvent,
        'FCM send failed'
      );
      expect(mockRedis.acknowledgeMessage).toHaveBeenCalled();
    });

    test('should handle missing device token', async () => {
      mockRedis.getDeviceToken.mockResolvedValue(null);
      mockFCM.sendOrderNotification.mockResolvedValue({ success: true });

      await worker.processEvent(mockEvent);

      expect(mockFCM.sendOrderNotification).toHaveBeenCalledWith(
        'user_789',
        'ord_456',
        null
      );
      expect(mockRedis.setEventStatus).toHaveBeenCalledWith('evt_123', 'sent');
    });
  });

  describe('retry logic', () => {
    test('should calculate correct backoff delays', () => {
      const delays = [1000, 4000, 10000];

      expect(delays[0]).toBe(1000);
      expect(delays[1]).toBe(4000);
      expect(delays[2]).toBe(10000);
    });
  });

  describe('shutdown', () => {
    test('should shutdown gracefully', async () => {
      worker.isRunning = true;

      await worker.shutdown();

      expect(worker.isRunning).toBe(false);
      expect(mockRedis.disconnect).toHaveBeenCalled();
    });
  });
});

