#!/bin/bash

echo "Creating Guaranteed Event Failures"
echo "===================================="

WEBHOOK_SECRET="7c29b9f8450d2d41c46a1a7e2d94c9fbb82b72d2f0b29f41f0c1a95d7e3a1f24"

# Step 1: Backup original .env
echo "Backing up original .env..."
cp .env .env.backup

# Step 2: Temporarily break FCM
echo "Temporarily breaking FCM configuration..."
sed -i 's/FCM_DRY_RUN=true/FCM_DRY_RUN=false/' .env
sed -i 's/FIREBASE_PROJECT_ID=webhook-d6f74/FIREBASE_PROJECT_ID=invalid-project-will-fail/' .env

echo "IMPORTANT: Restart your worker now (Ctrl+C and run 'npm run worker')"
read -p "Press Enter when you've restarted the worker..." -r

# Step 3: Send events that will fail
echo "Sending events that will fail..."

for i in {1..3}; do
  PAYLOAD='{"event_id":"evt_guaranteed_fail_'$(date +%s)'_'$i'","type":"order.created","data":{"order_id":"ord_fail_'$i'","userId":"user_fail_'$i'","amount":'$((1000 + i))'}}' 
  SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -hex | cut -d' ' -f2)
  
  echo "Sending failure event $i/3..."
  curl -X POST http://localhost:3000/api/webhook/order.created \
    -H "Content-Type: application/json" \
    -H "X-Signature: $SIGNATURE" \
    -H "X-Timestamp: $(date +%s)" \
    -d "$PAYLOAD" \
    -w "HTTP %{http_code}\n" \
    -s
  
  sleep 2
done

echo "Waiting 20 seconds for events to fail through retry cycle..."
echo "Watch your worker logs to see the retry attempts:"
echo "   - Attempt 1 (1s delay) → Fail"
echo "   - Attempt 2 (4s delay) → Fail" 
echo "   - Attempt 3 (10s delay) → Fail"
echo "   - Move to Dead Letter Queue"

# Countdown timer
for i in {20..1}; do
  echo -ne "$i seconds remaining...\r"
  sleep 1
done
echo -e "\n"

# Step 4: Check event status
echo "Checking event statuses..."
curl -s "http://localhost:3000/api/admin/events?limit=10" | jq -r '.events[] | select(.event_id | contains("guaranteed_fail")) | "\(.event_id): \(.status) (retries: \(.retryCount)) - \(.lastError // "no error")"'

# Step 5: Restore original configuration
echo "Restoring original .env configuration..."
mv .env.backup .env

echo "IMPORTANT: Restart your worker again to use original config"
echo "             (Ctrl+C and run 'npm run worker')"

echo -e "\nFailure creation complete!"
echo "Check your dashboard: http://localhost:3000/admin/events"
echo "Look for events with status 'failed' and Replay buttons"

# Step 6: Test replay functionality
echo -e "\nTesting Replay Functionality..."
FAILED_EVENT=$(curl -s "http://localhost:3000/api/admin/events" | jq -r '.events[] | select(.status == "failed") | .event_id' | head -n1)

if [ -n "$FAILED_EVENT" ] && [ "$FAILED_EVENT" != "null" ]; then
  echo "Found failed event to replay: $FAILED_EVENT"
  
  REPLAY_RESPONSE=$(curl -X POST "http://localhost:3000/api/admin/events" \
    -H "Content-Type: application/json" \
    -d "{\"action\":\"replay\",\"event_id\":\"$FAILED_EVENT\"}" \
    -w "%{http_code}" \
    -s)
  
  if [[ "$REPLAY_RESPONSE" == *"200" ]]; then
    echo "Replay API successful!"
    echo "Waiting 5 seconds for replay to process..."
    sleep 5
    
    echo "Event status after replay:"
    curl -s "http://localhost:3000/api/admin/events?search=$FAILED_EVENT" | jq -r '.events[] | select(.event_id == "'$FAILED_EVENT'") | "\(.event_id): \(.status) (retries: \(.retryCount))"'
  else
    echo "Replay failed: $REPLAY_RESPONSE"
  fi
else
  echo "No failed events found for replay test"
fi

echo -e "\nComplete! Your dashboard should now show:"
echo "   Failed events with red badges"
echo "   Replay buttons on failed events"
echo "   Updated metrics showing failures"
echo "   Search functionality working"
