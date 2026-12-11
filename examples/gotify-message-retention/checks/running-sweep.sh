#!/bin/bash
# Proof: a server that keeps running deletes messages once they become too old
# (periodic sweep), and the setting is also read from the config file.
. "$APEX_CHECKS/lib.sh"
CONFIG_FILE="$WORK/gotify-server.env"
printf 'GOTIFY_MESSAGE_RETENTIONDAYS=3\nGOTIFY_MESSAGE_RETENTIONCHECKSECONDS=1\n' > "$CONFIG_FILE"
start_server
T="$(new_app)"
A="$(send "$T" expiring)"; C="$(send "$T" twodays)"; send "$T" keeper >/dev/null
sleep 3   # several sweeps pass: nothing is old yet, nothing may be deleted
[ "$(titles)" = "expiring,keeper,twodays" ] || fail "fresh messages were deleted: $(titles)"
backdate "$A" 4; backdate "$C" 2
wait_titles "keeper,twodays" 20 || fail "expected the 4 day old message to be deleted while running, got: $(titles)"
sleep 2
[ "$(titles)" = "keeper,twodays" ] || fail "a message younger than 3 days was deleted: $(titles)"
echo "ok: periodic sweep deleted only the message older than 3 days (setting from config file)"
