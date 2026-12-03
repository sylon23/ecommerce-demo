#!/usr/bin/env bash
# Sends ROUNDS × (save cart, read cart, create order) straight to checkout-service.
# Prints start/end times for Grafana's absolute range. Each round adds one order to shop.db.
set -u
ROUNDS=${ROUNDS:-2000}
LABEL=${1:-burst}
kubectl -n obsv-ecommerce port-forward deploy/checkout-service 13003:3003 >/dev/null 2>&1 &
PF=$!
trap 'kill $PF 2>/dev/null' EXIT
sleep 3

H='Content-Type: application/json'
C='Cookie: obsv_sid=burst-test'
BODY='{"items":[{"id":1,"qty":2},{"id":3,"qty":1}]}'

echo "$(date '+%Y-%m-%d %H:%M:%S')  START $LABEL"
for i in $(seq 1 "$ROUNDS"); do
  curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:13003/cart -H "$H" -H "$C" -d "$BODY"
  curl -s -o /dev/null -w '%{http_code}\n' localhost:13003/cart -H "$C"
  curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:13003/orders -H "$H" -H "$C" -H 'X-Simulate-Outcome: success' -d "$BODY"
done | sort | uniq -c | tr '\n' ' '
echo
echo "$(date '+%Y-%m-%d %H:%M:%S')  END   $LABEL"
