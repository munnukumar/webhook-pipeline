#!/bin/bash

echo " Checking for required files..."
echo "================================"

MISSING_FILES=0

# Check required files
check_file() {
    if [ -f "$1" ]; then
        echo "$1"
    else
        echo "$1 - MISSING!"
        MISSING_FILES=$((MISSING_FILES + 1))
    fi
}

echo -e "\n Core Library Files:"
check_file "lib/redis.js"
check_file "lib/webhook-utils.js" 
check_file "lib/fcm.js"

echo -e "\n API Endpoints:"
check_file "pages/api/webhook/order.created.js"
check_file "pages/api/health.js"
check_file "pages/api/metrics.js"
check_file "pages/api/admin/events.js"

echo -e "\n Pages:"
check_file "pages/index.js"
check_file "pages/admin/events.js"

echo -e "\n Configuration:"
check_file "package.json"
check_file ".env"
check_file "worker.js"

echo -e "\n Summary:"
if [ $MISSING_FILES -eq 0 ]; then
    echo "All required files are present!"
else
    echo "$MISSING_FILES file(s) missing"
    echo ""
    echo "To fix the 500 errors, you need to create the missing files."
    echo "   Copy the code from the artifacts provided earlier."
fi

echo -e "\n Quick file size check:"
if [ -f "lib/redis.js" ]; then
    REDIS_SIZE=$(wc -l < lib/redis.js)
    echo "lib/redis.js: $REDIS_SIZE lines"
    if [ $REDIS_SIZE -lt 50 ]; then
        echo "⚠️  lib/redis.js seems too small - might be incomplete"
    fi
fi

if [ -f "pages/api/webhook/order.created.js" ]; then
    WEBHOOK_SIZE=$(wc -l < pages/api/webhook/order.created.js)
    echo "webhook endpoint: $WEBHOOK_SIZE lines"
    if [ $WEBHOOK_SIZE -lt 30 ]; then
        echo "⚠️  webhook endpoint seems too small - might be incomplete"
    fi
fi