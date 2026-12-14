#!/bin/sh
# What is typed on the command line beats the config file.
. "$APEX_CHECKS/lib.sh"
printf -- '--hidden\n--follow\n--max-depth=1\n' > "$CFG"
same "config alone" '.hidden.txt
link/
sub/
visible.txt' "$(run)"
same "command line overrides every config option" "$STOCK" "$(run --no-hidden --no-follow --max-depth=3)"
same "pattern and search path still work with a config" './sub/deep/far.txt' "$(run --max-depth 5 far .)"
