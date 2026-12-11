# Shared helpers: start the real Gotify server on a free local port with a
# temporary SQLite database and talk to it over its HTTP API (admin/admin).
set -u
BIN="${APEX_BUILD:?}/gotify"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/gotify-retention.XXXXXX")"
DB="$WORK/gotify.db"
LOG="$WORK/server.log"
SERVER_PID=""
AUTH="admin:admin"

cleanup() { stop_server; rm -rf "$WORK"; }
trap cleanup EXIT

fail() { echo "FAIL: $*"; echo "--- server log ---"; tail -30 "$LOG" 2>/dev/null; exit 1; }

free_port() { python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])'; }

# start_server [NAME=VALUE ...]  extra settings are passed as environment variables
start_server() {
  PORT="$(free_port)"
  URL="http://127.0.0.1:$PORT"
  : > "$WORK/empty.env"
  ( cd "$WORK" && exec env \
      GOTIFY_CONFIG_FILE="${CONFIG_FILE:-$WORK/empty.env}" \
      GOTIFY_SERVER_LISTENADDR=127.0.0.1 GOTIFY_SERVER_PORT="$PORT" \
      GOTIFY_DATABASE_DIALECT=sqlite3 GOTIFY_DATABASE_CONNECTION="$DB" \
      GOTIFY_UPLOADEDIMAGESDIR="$WORK/images" GOTIFY_PLUGINSDIR="" \
      GOTIFY_PASSSTRENGTH=4 "$@" "$BIN" serve ) >>"$LOG" 2>&1 &
  SERVER_PID=$!
  # ready = the real API answers an authenticated request (not just the port)
  for _ in $(seq 1 150); do
    if curl -fsS -u "$AUTH" "$URL/application" >/dev/null 2>&1; then return 0; fi
    kill -0 "$SERVER_PID" 2>/dev/null || fail "server exited during start"
    sleep 0.2
  done
  fail "server did not become ready"
}

stop_server() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null; wait "$SERVER_PID" 2>/dev/null; SERVER_PID=""
  fi
}

new_app() { curl -fsS -u "$AUTH" -H 'Content-Type: application/json' -d '{"name":"retention-check"}' "$URL/application" | jq -r .token; }

# send <token> <title>  -> prints message id
send() { curl -fsS -H "X-Gotify-Key: $1" -H 'Content-Type: application/json' -d "{\"title\":\"$2\",\"message\":\"body of $2\"}" "$URL/message" | jq -r .id; }

# titles of all messages the admin user can see, sorted, comma separated
titles() { curl -fsS -u "$AUTH" "$URL/message?limit=200" | jq -r '[.messages[].title] | sort | join(",")'; }

# backdate <id> <days>: make a stored message <days> days old (the only honest
# way to get an "old" message without waiting days). Uses the sqlite3 tool on
# the temporary database; works while the server is running or stopped.
backdate() {
  # update and count the changed rows in one step: with a running server the
  # next sweep may delete the row before a second query could look at it
  n="$(sqlite3 -cmd '.timeout 10000' "$DB" \
    "UPDATE messages SET date = strftime('%Y-%m-%d %H:%M:%S','now','-$2 days') || '+00:00' WHERE id = $1; SELECT changes();" | tail -1)"
  [ "$n" = "1" ] || fail "backdating message $1 did not take effect"
}

# wait_titles <expected> <seconds>: poll until the visible titles equal <expected>
wait_titles() {
  for _ in $(seq 1 $(( $2 * 5 ))); do
    [ "$(titles)" = "$1" ] && return 0
    sleep 0.2
  done
  return 1
}
