#!/bin/bash
# Proof: with retention set to 7 days, messages older than 7 days are deleted
# when the server starts; younger ones stay.
. "$APEX_CHECKS/lib.sh"
start_server
T="$(new_app)"
A="$(send "$T" old40)"; B="$(send "$T" old8)"; C="$(send "$T" young6)"; send "$T" fresh >/dev/null
[ "$(titles)" = "fresh,old40,old8,young6" ] || fail "seed messages missing: $(titles)"
stop_server
backdate "$A" 40; backdate "$B" 8; backdate "$C" 6
start_server GOTIFY_MESSAGE_RETENTIONDAYS=7
wait_titles "fresh,young6" 20 || fail "expected only fresh,young6 after start with 7 days retention, got: $(titles)"
echo "ok: old40 and old8 deleted, young6 and fresh kept"
