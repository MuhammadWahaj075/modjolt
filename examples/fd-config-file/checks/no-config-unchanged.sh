#!/bin/sh
# Guard: with no config file, fd behaves exactly as before.
. "$APEX_CHECKS/lib.sh"
rmdir "$XDG_CONFIG_HOME/fd"
same "no config file: stock output" "$STOCK" "$(run)"
[ -z "$(cd "$T/tree" && "$FD" 2>&1 >/dev/null)" ] || fail "something on stderr without a config file"
same "-H still works" '.hidden.txt
link
sub/
sub/deep/
sub/deep/far.txt
visible.txt' "$(run -H)"
[ ! -e "$XDG_CONFIG_HOME/fd" ] && [ -z "$(ls -A "$HOME")" ] || fail "fd created files in the config or home folder"
