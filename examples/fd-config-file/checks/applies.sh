#!/bin/sh
# Options in $XDG_CONFIG_HOME/fd/config are applied: one per line, comments and blank lines allowed.
. "$APEX_CHECKS/lib.sh"
printf '# my defaults\n\n   # indented comment\n--hidden\n  --follow  \n' > "$CFG"
same "config file adds --hidden and --follow" '.hidden.txt
link/
link/linked.txt
sub/
sub/deep/
sub/deep/far.txt
visible.txt' "$(run)"
# a value option, written as --name=value
printf -- '--extension=txt\n--max-depth=1\n' > "$CFG"
same "option with a value" 'visible.txt' "$(run)"
# FD_CONFIG_PATH names another file and wins over the default location
printf -- '--hidden\n' > "$T/other.conf"
same "FD_CONFIG_PATH" '.hidden.txt
link
sub/
sub/deep/
sub/deep/far.txt
visible.txt' "$(FD_CONFIG_PATH="$T/other.conf" run)"
