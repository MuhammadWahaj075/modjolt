#!/bin/sh
# Mistakes in the config file are reported with the file and line, not silently turned into a search pattern.
. "$APEX_CHECKS/lib.sh"
printf -- '--hidden\n# note\nvisible\n' > "$CFG"
if err="$(cd "$T/tree" && "$FD" 2>&1 >/dev/null)"; then fail "a line that is not an option was accepted"; fi
echo "$err"
echo "$err" | grep -q "$CFG" || fail "error does not name the config file"
echo "$err" | grep -q "line 3" || fail "error does not name the line"
# an unknown option: fd fails, and says the config file is involved
printf -- '--no-such-option\n' > "$CFG"
if err="$(cd "$T/tree" && "$FD" 2>&1 >/dev/null)"; then fail "unknown option accepted"; fi
echo "$err"
echo "$err" | grep -q "$CFG" || fail "unknown-option error does not point at the config file"
# and the way out works
same "FD_NO_CONFIG=1 rescues a broken config" "$STOCK" "$(FD_NO_CONFIG=1 run)"
# FD_CONFIG_PATH pointing at a missing file: a warning, and the search still runs
rm "$CFG"
out="$(cd "$T/tree" && FD_CONFIG_PATH="$T/nope" "$FD" 2>"$T/err" | LC_ALL=C sort)"
same "missing FD_CONFIG_PATH file still searches" "$STOCK" "$out"
grep -q "$T/nope" "$T/err" || fail "no warning about the missing FD_CONFIG_PATH file"
