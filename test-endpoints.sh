#!/bin/bash

echo "🧪 Testing Individual Endpoints"
echo "==============================="

BASE_URL="http://localhost:3000"
WEBHOOK_SECRET="7c29b9f8450d2d41c46a1a7e2d94c9fbb82b72d2f0b29f41f0c1a95d7e3a1f24"

# Test 1: Health Check
echo -e "\n1 Testing Health Endpoint"
echo "-----------------------------"
curl -s "$BASE_URL/api/health" | jq '.' || curl -s "$BASE_URL/api/health"

# Test 2: Metrics
echo -e "\n2️ Testing Metrics Endpoint"
echo "-----------------------------"
curl -s "$BASE_URL/api/metrics" | jq '.' || curl -s "$BASE_URL/api/metrics"

# Test 3: Admin Events (should work now)
echo -e "\n3  Testing Admin Events Endpoint"
echo "-----------------------------------"
curl -s "$BASE_URL/api/admin/events?limit=5" | jq '.events | length' 2>/dev/null || curl -s "$BASE_URL/api/admin/events?limit=5"

# Test 4: Simple webhook with detailed logging
echo -e "\n4️  Testing Webhook Endpoint (Valid)"
echo "------------------------------------"
PAYLOAD='{"event_id":"evt_test_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_test","userId":"user_42","amount":1599}}'
TIMESTAMP=$(date +%s)
SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -hex | cut -d' ' -f2)

echo "Payload: $PAYLOAD"
echo "Signature: $SIGNATURE"
echo "Timestamp: $TIMESTAMP"

echo -e "\nSending request..."
curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $SIGNATURE" \
  -H "X-Timestamp: $TIMESTAMP" \
  -d "$PAYLOAD" \
  -w "\nHTTP Status: %{http_code}\nResponse Time: %{time_total}s\n" \
  -v

# Test 5: Invalid signature (should return 401, not 500)
echo -e "\n5️ Testing Invalid Signature"
echo "------------------------------"
INVALID_PAYLOAD='{"event_id":"evt_invalid_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_invalid","userId":"user_42","amount":1599}}'
TIMESTAMP=$(date +%s)

echo "Payload: $INVALID_PAYLOAD"
echo "Invalid Signature: invalid-signature-test"

curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: invalid-signature-test" \
  -H "X-Timestamp: $TIMESTAMP" \
  -d "$INVALID_PAYLOAD" \
  -w "\nHTTP Status: %{http_code}\n" \
  -s

echo -e "\n Individual endpoint testing complete!"
echo "Check the Next.js terminal for detailed error logs if any test failed"