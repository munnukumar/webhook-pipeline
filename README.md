> Harsh:
# Webhook Processing Pipeline

A full-stack pipeline for processing third-party webhooks, queuing events in Redis, and sending Firebase Cloud Messaging (FCM) notifications with a Next.js dashboard.

## Architecture Overview

┌─────────────────┐    ┌──────────────┐    ┌─────────────┐    ┌─────────────┐
│   Third-Party   │───▶│   Webhook    │───▶│    Redis    │───▶│   Worker    │
│   Service       │    │   Endpoint   │    │   Stream    │    │   Process   │
└─────────────────┘    └──────────────┘    └─────────────┘    └─────────────┘
                              │                                       │
                              ▼                                       ▼
                       ┌──────────────┐                      ┌─────────────┐
                       │ Rate Limit   │                      │    FCM      │
                       │ + Idempotency│                      │ Notification│
                       └──────────────┘                      └─────────────┘
                                                                     │
                                                              ┌─────────────┐
                                                              │    DLQ      │
                                                              │  (3 fails)  │
                                                              └─────────────┘

┌─────────────────┐    ┌──────────────┐    ┌─────────────┐
│   Dashboard     │───▶│    Admin     │───▶│   Replay    │
│   (Next.js)     │    │   Events     │    │   Failed    │
└─────────────────┘    └──────────────┘    └─────────────┘

## Setup Instructions

### Prerequisites
- Node.js 18+
- Redis server
- Firebase project with FCM enabled

### Installation

1. Clone the repository:
git clone <repo-url>
cd webhook-pipeline
npm install

2. Environment Variables:
Create .env.local file:
# Redis Configuration
REDIS_URL=redis://localhost:6379

# Webhook Security
WEBHOOK_SECRET=your-webhook-secret-key

# Firebase Configuration
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxx@your-project.iam.gserviceaccount.com

# Optional: FCM Testing
FCM_DRY_RUN=true

# Next.js
NEXTAUTH_SECRET=your-nextjs-secret
NEXTAUTH_URL=http://localhost:3000

3. Start Redis:
# Using Docker
docker run -d -p 6379:6379 redis:alpine

# Or install locally
redis-server

4. Start the application:
# Development mode
npm run dev

# Start worker (in separate terminal)
npm run worker

## API Endpoints

### Webhook Endpoint
- POST /api/webhook/order.created
  - Headers: X-Signature, X-Timestamp
  - Body: JSON event payload
  - Rate limit: 10 requests / 10 seconds per IP

### Health & Metrics
- GET /api/health - Service health check
- GET /api/metrics - Event processing metrics

### Admin Dashboard
- /admin/events - Event inspection and replay

## Usage Examples

### Valid Webhook Request
curl -X POST http://localhost:3000/api/webhook/order.created \
  -H "Content-Type: application/json" \
  -H "X-Timestamp: $(date +%s)" \
  -H "X-Signature: $(echo -n '{"event_id":"evt_12345","type":"order.created","data":{"order_id":"ord_987","userId":"user_42","amount":1599}}' | openssl dgst -sha256 -hmac 'your-webhook-secret' -hex | cut -d' ' -f2)" \
  -d '{"event_id":"evt_12345","type":"order.created","data":{"order_id":"ord_987","userId":"user_42","amount":1599}}'

### Register FCM Token
# Register device token for user
redis-cli SET "fcm:token:user_42" "device-token-here"

## Testing

Run tests:
npm test

Run specific test suites:
npm test -- webhook.test.ts
npm test -- worker.test.ts

## Scripts

- npm run dev - Start Next.js development server
- npm run build - Build production bundle
- npm run start - Start production server
- npm run worker - Start background worker
- npm test - Run Jest tests
- npm run lint - Run ESLint

## Security Features

- HMAC-SHA256 signature

> Harsh:
verification
- Timestamp validation (5-minute window)
- Rate limiting (10 req/10s per IP)
- Idempotency protection (24-hour window)
- Raw body validation for HMAC

## Queue Features

- Redis Streams for event queuing
- Consumer groups with acknowledgment
- Exponential backoff retry (1s → 4s → 10s)
- Dead Letter Queue after 3 failures
- Event status tracking

## Monitoring

- Health checks for Redis connectivity
- Metrics for received/sent/failed events
- Event status dashboard
- Failed event replay functionality

## Production Considerations

- Set FCM_DRY_RUN=false for live notifications
- Use Redis Cluster for high availability
- Implement proper logging and monitoring
- Scale workers based on queue depth
- Use environment-specific Firebase projects
