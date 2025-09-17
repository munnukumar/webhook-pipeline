
#!/bin/bash

echo "Testing Event Lifecycle: Queue → Process → Fail/Success + Replay"
echo "=================================================================="

BASE_URL="http://localhost:3000"
WEBHOOK_SECRET="7c29b9f8450d2d41c46a1a7e2d94c9fbb82b72d2f0b29f41f0c1a95d7e3a1f24"

# Helper function to generate HMAC signature
generate_signature() {
  local payload="$1"
  echo -n "$payload" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -hex | cut -d' ' -f2
}

# Helper function to wait and show status
wait_and_check_status() {
  local event_id="$1"
  local description="$2"
  
  echo " Waiting for $description to process..."
  sleep 3
  
  echo " Checking event status via dashboard API..."
  curl -s "$BASE_URL/api/admin/events?search=$event_id" | jq -r ".events[] | select(.event_id==\"$event_id\") | \"Status: \(.status), Retries: \(.retryCount), Error: \(.lastError // \"none\")\""
}

echo -e "\ Step 1: Setup - Stop Worker to Create Failures"
echo "=================================================="
echo "⚠️  IMPORTANT: Stop your worker (Ctrl+C in worker terminal) to simulate processing failures"
echo " This will cause events to queue but not process, leading to timeouts/failures"
read -p "Press Enter when you've stopped the worker..." -r

echo -e "\n Step 2: Send Events That Will Queue But Not Process"
echo "====================================================="

# Send successful event first (when worker is stopped)
SUCCESS_PAYLOAD='{"event_id":"evt_success_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_success_test","userId":"user_42","amount":2999}}'
SUCCESS_SIGNATURE=$(generate_signature "$SUCCESS_PAYLOAD")
SUCCESS_TIMESTAMP=$(date +%s)
SUCCESS_EVENT_ID=$(echo "$SUCCESS_PAYLOAD" | jq -r '.event_id')

echo " Sending successful event: $SUCCESS_EVENT_ID"
curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $SUCCESS_SIGNATURE" \
  -H "X-Timestamp: $SUCCESS_TIMESTAMP" \
  -d "$SUCCESS_PAYLOAD" \
  -w "HTTP %{http_code}\n" \
  -s

# Send event that will fail (worker stopped)
FAIL_PAYLOAD='{"event_id":"evt_fail_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_fail_test","userId":"user_42","amount":1599}}'
FAIL_SIGNATURE=$(generate_signature "$FAIL_PAYLOAD")
FAIL_TIMESTAMP=$(date +%s)
FAIL_EVENT_ID=$(echo "$FAIL_PAYLOAD" | jq -r '.event_id')

echo " Sending event that will fail: $FAIL_EVENT_ID"
curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $FAIL_SIGNATURE" \
  -H "X-Timestamp: $FAIL_TIMESTAMP" \
  -d "$FAIL_PAYLOAD" \
  -w "HTTP %{http_code}\n" \
  -s

echo -e "\n Step 3: Check Events Are Queued"
echo "=================================="
echo "Both events should be in 'queued' status since worker is stopped"

wait_and_check_status "$SUCCESS_EVENT_ID" "success event"
wait_and_check_status "$FAIL_EVENT_ID" "failure event"

echo -e "\n Step 4: Restart Worker to Process Success Event"
echo "=================================================="
echo " Now restart your worker (npm run worker) to process events"
echo " The worker will try to process both events"
read -p "Press Enter when you've restarted the worker..." -r

echo -e "\n Waiting for worker to process events..."
sleep 5

wait_and_check_status "$SUCCESS_EVENT_ID" "success event"
wait_and_check_status "$FAIL_EVENT_ID" "processing event"

echo -e "\n Step 5: Simulate FCM Failure"
echo "==============================="
echo "To create a real failure, we'll temporarily break FCM by setting invalid credentials"

# Method 1: Send event that will cause FCM to fail
echo "📱 Creating FCM failure scenario..."

# Create an event with invalid user (no FCM token, and let's break FCM)
BROKEN_PAYLOAD='{"event_id":"evt_broken_'$(date +%s)'","type":"order.created","data":{"order_id":"ord_broken_test","userId":"user_nonexistent","amount":999}}'
BROKEN_SIGNATURE=$(generate_signature "$BROKEN_PAYLOAD")  
BROKEN_TIMESTAMP=$(date +%s)
BROKEN_EVENT_ID=$(echo "$BROKEN_PAYLOAD" | jq -r '.event_id')

echo " Sending event that SUCCESS_EVENT_ID"
echo "   Broken Event: $BROKEN_EVENT_ID"
