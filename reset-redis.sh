#!/bin/bash

echo "Resetting Redis rate limits and cleaning up..."

# Clear all rate limit keys
echo "Clearing rate limit keys..."
redis-cli --scan --pattern "rate_limit:*" | xargs redis-cli del 2>/dev/null || echo "No rate limit keys found"

# Clear processed event keys (for testing idempotency)
echo "Clearing processed event keys..."
redis-cli --scan --pattern "processed:*" | xargs redis-cli del 2>/dev/null || echo "No processed keys found"

# Show current metrics
echo "Current metrics:"
redis-cli mget metrics:received metrics:sent metrics:failed metrics:dlq metrics:deduped 2>/dev/null || echo "No metrics found"

# Check stream lengths
echo "Stream info:"
MAIN_COUNT=$(redis-cli xlen orders-stream 2>/dev/null || echo "0")
DLQ_COUNT=$(redis-cli xlen orders-dlq 2>/dev/null || echo "0")
echo "  orders-stream: $MAIN_COUNT events"
echo "  orders-dlq: $DLQ_COUNT events"

# Set test FCM token
echo "📱 Setting test FCM token for user_42..."
redis-cli set "fcm:token:user_42" "test-device-token-12345" > /dev/null 2>&1

echo "Redis cleanup complete!"
echo "You can now run tests without rate limiting issues"