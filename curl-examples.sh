
#!/bin/bash

# Webhook Pipeline - cURL Testing Examples (FINAL FIXED VERSION)
# Updated to fix all issues

BASE_URL="http://localhost:3000"
WEBHOOK_SECRET="7c29b9f8450d2d41c46a1a7e2d94c9fbb82b72d2f0b29f41f0c1a95d7e3a1f24"

echo "Webhook Pipeline Testing Examples"
echo "=================================="
echo "Using webhook secret: ${WEBHOOK_SECRET:0:20}..."

# Helper function to generate HMAC signature
generate_signature() {
  local payload="$1"
  echo -n "$payload" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -hex | cut -d' ' -f2
}

# Test if server is running
echo "Checking if server is running..."
HEALTH_CHECK=$(curl -s "$BASE_URL/api/health" -w "%{http_code}" -o /tmp/health_response 2>/dev/null || echo "000")
if [ "$HEALTH_CHECK" != "200" ]; then
    echo " Server not running at $BASE_URL (HTTP: $HEALTH_CHECK)"
    echo " Please start your server with: npm run dev"
    exit 1
fi
echo "Server is running"

# Wait for any previous rate limits to clear
echo "Waiting 10 seconds to clear any previous rate limits..."
sleep 20

# 1. Valid webhook request
echo -e "\n Test 1: Valid Webhook Request"
echo "--------------------------------"

PAYLOAD='{"event_id":"evt_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_'$(date +%s)'","userId":"user_42","amount":1599}}'
TIMESTAMP=$(date +%s)
SIGNATURE=$(generate_signature "$PAYLOAD")

echo " Generated signature: $SIGNATURE"
echo " Payload: $PAYLOAD"
echo " Timestamp: $TIMESTAMP"

# Make the request and save response to file for parsing
curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $SIGNATURE" \
  -H "X-Timestamp: $TIMESTAMP" \
  -d "$PAYLOAD" \
  -w "%{http_code}|%{time_total}" \
  -s -o /tmp/test1_response > /tmp/test1_status

# Parse response
STATUS_TIME=$(cat /tmp/test1_status)
HTTP_CODE=$(echo "$STATUS_TIME" | cut -d'|' -f1)
TIME_TOTAL=$(echo "$STATUS_TIME" | cut -d'|' -f2)
BODY=$(cat /tmp/test1_response)

echo "Response: $BODY"
echo "Response Time: ${TIME_TOTAL}s"
echo "HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "200" ]; then
    echo "Test 1 PASSED"
else
    echo "Test 1 FAILED - Expected 200, got $HTTP_CODE"
fi

# Store for idempotency test
LAST_EVENT_ID=$(echo "$PAYLOAD" | grep -o '"event_id":"[^"]*"' | cut -d'"' -f4)
LAST_PAYLOAD="$PAYLOAD"
LAST_SIGNATURE="$SIGNATURE"
LAST_TIMESTAMP="$TIMESTAMP"

# Small delay between tests
sleep 1

# 2. Duplicate webhook (idempotency test)
echo -e "\nTest 2: Duplicate Webhook (Idempotency)"
echo "----------------------------------------"

echo "Sending same event again: $LAST_EVENT_ID"

curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $LAST_SIGNATURE" \
  -H "X-Timestamp: $LAST_TIMESTAMP" \
  -d "$LAST_PAYLOAD" \
  -w "%{http_code}" \
  -s -o /tmp/test2_response > /tmp/test2_status

HTTP_CODE=$(cat /tmp/test2_status)
BODY=$(cat /tmp/test2_response)
echo "Response: $BODY"
echo "HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "200" ] && [[ "$BODY" == *"already processed"* ]]; then
    echo "Test 2 PASSED - Idempotency working"
elif [ "$HTTP_CODE" = "200" ]; then
    echo "⚠️  Test 2 PARTIAL - Got 200 but response doesn't mention 'already processed'"
else
    echo "Test 2 FAILED - Expected 200, got $HTTP_CODE"
fi

sleep 1

# 3. Invalid signature
echo -e "\nTest 3: Invalid Signature"
echo "---------------------------"

INVALID_PAYLOAD='{"event_id":"evt_invalid_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_123","userId":"user_42","amount":1599}}'
TIMESTAMP=$(date +%s)

curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: invalid-signature-here" \
  -H "X-Timestamp: $TIMESTAMP" \
  -d "$INVALID_PAYLOAD" \
  -w "%{http_code}" \
  -s -o /tmp/test3_response > /tmp/test3_status

HTTP_CODE=$(cat /tmp/test3_status)
BODY=$(cat /tmp/test3_response)

echo "Response: $BODY"
echo "HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "401" ]; then
    echo " Test 3 PASSED - InvalidASSED - Invalid signature rejected"
elif [ "$HTTP_CODE" = "500" ]; then
    echo "Test 3 FAILED - Internal server error (missing webhook endpoint or utils?)"
    echo "Check if pages/api/webhook/order.created.js and lib/webhook-utils.js exist"
el
    echo "Test 3 FAILED - Expected 401, got $HTTP_CODE"
fi

sleep 1

# 4. Expired timestamp
echo -e "\nTest 4: Expired Timestamp"
echo "---------------------------"

EXPIRED_PAYLOAD='{"event_id":"evt_expired_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_expired","userId":"user_42","amount":1599}}'
EXPIRED_TIMESTAMP=$(($(date +%s) - 400))  # 6+ minutes ago
EXPIRED_SIGNATURE=$(generate_signature "$EXPIRED_PAYLOAD")

echo "Using expired timestamp: $EXPIRED_TIMESTAMP"

curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $EXPIRED_SIGNATURE" \
  -H "X-Timestamp: $EXPIRED_TIMESTAMP" \
  -d "$EXPIRED_PAYLOAD" \
  -w "%{http_code}" \
  -s -o /tmp/test4_response > /tmp/test4_status

HTTP_CODE=$(cat /tmp/test4_status)
BODY=$(cat /tmp/test4_response)

echo " Response: $BODY"
echo " HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "400" ]; then
    echo "Test 4 PASSED - Expired timestamp rejected"
else
    echo "Test 4 FAILED - Expected 400, got $HTTP_CODE"
fi

sleep 2

# 5. Rate limiting test (reduced to avoid affecting other tests)
echo -e "\n⚡ Test 5: Rate Limiting (12 requests rapidly)"
echo "---------------------------------------------"

echo "🏃‍♂️ Sending 12 rapid requests to trigger rate limiting..."
RATE_LIMITED_COUNT=0
SUCCESS_COUNT=0

for i in {1..12}; do
  # Generate unique event ID with nanoseconds
  UNIQUE_ID=$(date +%s%N | head -c 18)
  RATE_PAYLOAD='{"event_id":"evt_rate_'$UNIQUE_ID'_'$i'","type":"order.created","data":{"order_id":"ord_'$i'","userId":"user_42","amount":1599}}'
  RATE_SIGNATURE=$(generate_signature "$RATE_PAYLOAD")
  TIMESTAMP=$(date +%s)
  
  HTTP_CODE=$(curl -X POST "$BASE_URL/api/webhook/order.created" \
    -H "Content-Type: application/json" \
    -H "X-Signature: $RATE_SIGNATURE" \
    -H "X-Timestamp: $TIMESTAMP" \
    -d "$RATE_PAYLOAD" \
    -w "%{http_code}" \
    -s -o /dev/null)
  
  if [ "$HTTP_CODE" = "429" ]; then
    echo -n "($i)"
    RATE_LIMITED_COUNT=$((RATE_LIMITED_COUNT + 1))
  else
    echo -n "($i)"
    SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
  fi
  
  # Show every 4th request on new line
  if [ $((i % 4)) -eq 0 ]; then
    echo ""
  fi
  
  # Small delay to not overwhelm
  sleep 0.1
done

echo -e "\nRate Limit Results: $SUCCESS_COUNT successful, $RATE_LIMITED_COUNT rate-limited"

if [ "$RATE_LIMITED_COUNT" -gt 0 ]; then
    echo "Test 5 PASSED - Rate limiting is working"
else
    echo "⚠️  Test 5 WARNING - No rate limiting detected"
fi

# Wait longer for rate limit to reset
echo "Waiting 12 seconds for rate limit to fully reset..."
sleep 12

# 6. Health check
echo -e "\nTest 6: Health Check"
echo "-----------------------"

curl -X GET "$BASE_URL/api/health" \
  -H "Accept: application/json" \
  -w "%{http_code}" \
  -s -o /tmp/health_response > /tmp/health_status

HTTP_CODE=$(cat /tmp/health_status)
BODY=$(cat /tmp/health_response)

echo "Health Status:"
if command -v jq &> /dev/null; then
    echo "$BODY" | jq '.' 2>/dev/null || echo "$BODY"
else
    echo "$BODY"
fi
echo "HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "200" ]; then
    echo "Test 6 PASSED - Health check OK"
else
    echo "Test 6 FAILED - Health check failed"
fi

# 7. Metrics
echo -e "\nTest 7: Metrics"
echo "-----------------"

curl -X GET "$BASE_URL/api/metrics" \
  -H "Accept: application/json" \
  -w "%{http_code}" \
  -s -o /tmp/metrics_response > /tmp/metrics_status

HTTP_CODE=$(cat /tmp/metrics_status)
BODY=$(cat /tmp/metrics_response)

echo "Current Metrics:"
if command -v jq &> /dev/null; then
    echo "$BODY" | jq '.' 2>/dev/null || echo "$BODY"
   
    RECEIVED=$(echo "$BODY" | jq -r '.received // 0' 2>/dev/null || echo "0")
    SENT=$(echo "$BODY" | jq -r '.sent // 0' 2>/dev/null || echo "0")
    echo "Summary: Received=$RECEIVED, Sent=$SENT"
else
    echo "$BODY"
fi
echo " HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "200" ]; then
    echo "Test 7 PASSED - Metrics endpoint working"
else
    echo "Test 7 FAILED - Metrics endpoint failed"
fi

# 8. Admin - Get Events
echo -e "\nTest 8: Admin - Get Recent Events"
echo "------------------------------------"

curl -X GET "$BASE_URL/api/admin/events?limit=3" \
  -H "Accept: application/json" \
  -w "%{http_code}" \
  -s -o /tmp/events_response > /tmp/events_status

HTTP_CODE=$(cat /tmp/events_status)
BODY=$(cat /tmp/events_response)

echo "Recent Events:"
if command -v jq &> /dev/null; then
    EVENT_COUNT=$(echo "$BODY" | jq -r '.events | length' 2>/dev/null || echo "0")
    echo "Found $EVENT_COUNT recent events"
    echo "$BODY" | jq '.events[0:2] | .[] | {event_id, status, timestamp}' 2>/dev/null || echo "$BODY"
else
    echo "$BODY"
fi
echo "HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "200" ]; then
    echo "Test 8 PASSED - Admin events endpoint working"
elif [ "$HTTP_CODE" = "500" ]; then
    echo "Test 8 FAILED - Internal server error (missing admin API?)"
    echo "Check if pages/api/admin/events.js exists"
else
    echo "Test 8 FAILED - Admin events endpoint failed"
fi

# 9. Register FCM Token
echo -e "\nTest 9: Register FCM Token"
echo "-----------------------------"

if command -v redis-cli &> /dev/null; then
    echo "Setting up FCM token for user_42..."
    redis-cli SET "fcm:token:user_42" "test-device-token-from-curl-script" > /dev/null 2>&1
    
    # Verify it was set
    TOKEN=$(redis-cli GET "fcm:token:user_42" 2>/dev/null || echo "")
    if [ "$TOKEN" = "test-device-token-from-curl-script" ]; then
        echo "FCM token registered successfully: $TOKEN"
    else
        echo "Failed to register FCM token"
    fi
else
    echo "redis-cli not found. Trying alternative methods..."
    echo "You can manually set: redis-cli SET \"fcm:token:user_42\" \"test-device-token\""
fi

# 10. Final End-to-End Test
echo -e "\nTest 10: End-to-End Test (Watch Worker Logs!)"
echo "-----------------------------------------------"

E2E_PAYLOAD='{"event_id":"evt_e2e_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_e2e_final","userId":"user_42","amount":2599}}'
E2E_SIGNATURE=$(generate_signature "$E2E_PAYLOAD")
E2E_TIMESTAMP=$(date +%s)

echo "Sending final end-to-end test event..."
echo "Watch your worker terminal for processing logs!"

curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $E2E_SIGNATURE" \
  -H "X-Timestamp: $E2E_TIMESTAMP" \
  -d "$E2E_PAYLOAD" \
  -w "%{http_code}|%{time_total}" \
  -s -o /tmp/e2e_response > /tmp/e2e_status

STATUS_TIME=$(cat /tmp/e2e_status)
HTTP_CODE=$(echo "$STATUS_TIME" | cut -d'|' -f1)
TIME_TOTAL=$(echo "$STATUS_TIME" | cut -d'|' -f2)
BODY=$(cat /tmp/e2e_response)

echo "Response: $BODY"
echo "Response Time: ${TIME_TOTAL}s"
echo "HTTP Status: $HTTP_CODE"

if [ "$HTTP_CODE" = "200" ]; then
    echo "Test 10 PASSED - End-to-end test successful"
    echo "Check worker logs to confirm processing"
elif [ "$HTTP_CODE" = "429" ]; then
    echo "⚠️  Test 10 PARTIAL - Rate limited (rate limiting is working!)"
else
    echo "Test 10 FAILED - Expected 200, got $HTTP_CODE"
fi

# Cleanup temporary files
rm -f /tmp/test*_response /tmp/test*_status /tmp/health_response /tmp/health_status
rm -f /tmp/metrics_response /tmp/metrics_status /tmp/events_response /tmp/events_status
rm -f /tmp/e2e_response /tmp/e2e_status

echo -e "\nTesting completed!"
echo "=================================="
echo -e "\nTest Summary Complete"
echo "- If any tests failed with 500 errors, check that all required files exist"
echo "- Visit dashboard: http://localhost:3000/admin/events"
echo "- Check metrics: http://localhost:3000/api/metrics"
echo "- Monitor worker logs for event processing"

echo -e "\nIf you got 500 errors, you may be missing these files:"
echo "  - pages/api/webhook/order.created.js"
echo "  -pages/api/admin/events.js"
echo "  - lib/webhook-utils.js"
echo "  - lib/redis.js"
