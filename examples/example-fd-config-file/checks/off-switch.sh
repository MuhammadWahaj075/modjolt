#!/bin/sh
# FD_NO_CONFIG switches the config file off (default location and FD_CONFIG_PATH alike).
. "$APEX_CHECKS/lib.sh"
printf -- '--hidden\n--follow\n' > "$CFG"
out="$(run)"
echo "$out" | grep -qx '.hidden.txt' || fail "config file was not applied, so the off switch proves nothing"
same "FD_NO_CONFIG=1 gives stock output" "$STOCK" "$(FD_NO_CONFIG=1 run)"
same "FD_NO_CONFIG=1 also beats FD_CONFIG_PATH" "$STOCK" "$(FD_NO_CONFIG=1 FD_CONFIG_PATH="$CFG" run)"
same "empty FD_NO_CONFIG does not switch it off" "$out" "$(FD_NO_CONFIG= run)"
