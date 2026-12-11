#!/bin/bash
# The Go files this mod touches stay gofmt-formatted (the app's own lint requires it).
out="$(gofmt -l config/config.go config/keys.go database/message.go router/router.go)"
[ -z "$out" ] || { echo "FAIL: not gofmt-formatted: $out"; exit 1; }
echo "ok: gofmt clean"
