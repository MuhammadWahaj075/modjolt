#!/bin/bash
# Proof: a negative retention is refused at start-up with a message naming the
# setting, instead of silently deleting everything or being ignored.
. "$APEX_CHECKS/lib.sh"
start_server
T="$(new_app)"; A="$(send "$T" ancient)"
stop_server
backdate "$A" 4000
PORT="$(free_port)"
out="$(cd "$WORK"; exec 2>&1; env GOTIFY_CONFIG_FILE="$WORK/empty.env" GOTIFY_SERVER_LISTENADDR=127.0.0.1 GOTIFY_SERVER_PORT="$PORT" \
  GOTIFY_DATABASE_CONNECTION="$DB" GOTIFY_UPLOADEDIMAGESDIR="$WORK/images" GOTIFY_PLUGINSDIR="" \
  GOTIFY_MESSAGE_RETENTIONDAYS=-5 "$BIN" serve & pid=$!; ( sleep 8; kill $pid 2>/dev/null ) >/dev/null 2>&1 & wait $pid; echo "exit=$?")"
echo "$out" | tail -5
echo "$out" | grep -q "GOTIFY_MESSAGE_RETENTIONDAYS" || fail "no error naming GOTIFY_MESSAGE_RETENTIONDAYS"
echo "$out" | grep -q "exit=1" || fail "server did not refuse to start with a negative retention"
start_server
[ "$(titles)" = "ancient" ] || fail "message lost after refused start: $(titles)"
echo "ok: negative retention refused, nothing deleted"
