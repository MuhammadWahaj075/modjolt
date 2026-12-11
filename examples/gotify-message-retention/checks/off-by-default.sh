#!/bin/bash
# Guard: without the setting (and with it set to 0) nothing is ever deleted,
# however old the messages are.
. "$APEX_CHECKS/lib.sh"
start_server
T="$(new_app)"
A="$(send "$T" ancient)"; send "$T" fresh >/dev/null
stop_server
backdate "$A" 4000
start_server
sleep 3
[ "$(titles)" = "ancient,fresh" ] || fail "default settings deleted messages: $(titles)"
stop_server
start_server GOTIFY_MESSAGE_RETENTIONDAYS=0 GOTIFY_MESSAGE_RETENTIONCHECKSECONDS=1
sleep 3
[ "$(titles)" = "ancient,fresh" ] || fail "retention 0 deleted messages: $(titles)"
echo "ok: off by default, 0 means off"
