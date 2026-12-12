# From either monitor, Super+1/2/3 land on workspaces 1/2/3 (stock Omarchy: 11/12/13 on the second
# monitor), Super+Shift+4 moves a window to 4, and nothing is renumbered by a reload or a replug.
. "$MODJOLT_CHECKS/lib.sh"
out=$(stand_in keys)
echo "$out"
for want in "key from=Virtual-1 Super+2 -> 2@" "key from=PROBE-2 Super+1 -> 1@" "key from=PROBE-2 Super+2 -> 2@" "key from=PROBE-2 Super+3 -> 3@" \
  "move from=PROBE-2 Super+Shift+4 -> 4@" "after reload: A@1 B@4" "after replug: A@1 B@4"; do
  echo "$out" | grep -qF "$want" || { echo "FAIL: expected \"$want\""; exit 1; }
done
