// Jest setup file
import { jest } from '@jest/globals';

// Set test environment variables
process.env.WEBHOOK_SECRET = 'test-webhook-secret';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.FCM_DRY_RUN = 'true';
process.env.NODE_ENV = 'test';

// Mock console methods to reduce noise in tests
global.console = {
  ...console,
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

// Global test timeout
jest.setTimeout(10000);

// Clean up after each test
afterEach(() => {
  jest.clearAllMocks();
});

// Mock Firebase Admin SDK
jest.mock('firebase-admin', () => ({
  initializeApp: jest.fn(),
  credential: {
    cert: jest.fn(() => ({}))
  },
  messaging: jest.fn(() => ({
    send: jest.fn().mockResolvedValue('mock-message-id')
  }))
}));

// Mock Redis client for tests
jest.mock('redis', () => ({
  createClient: jest.fn(() => ({
    connect: jest.fn(),
    disconnect: jest.fn(),
    on: jest.fn(),
    ping: jest.fn().mockResolvedValue('PONG'),
    exists: jest.fn(),
    setEx: jest.fn(),
    get: jest.fn(),
    incr: jest.fn(),
    expire: jest.fn(),
    xAdd: jest.fn(),
    xReadGroup: jest.fn(),
    xGroupCreate: jest.fn(),
    xAck: jest.fn(),
    xRange: jest.fn(),
    xRevRange: jest.fn(),
    hSet: jest.fn(),
    hGetAll: jest.fn()
  }))
}));