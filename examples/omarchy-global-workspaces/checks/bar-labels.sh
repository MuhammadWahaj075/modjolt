# The bar labels each monitor from ~/.local/state/omarchy/monitors/workspaces (its connector -> block of
# ten). With global workspaces no monitor may be left on a block other than the first, also when the file
# is still there from Omarchy's per-monitor numbering.
. "$MODJOLT_CHECKS/lib.sh"
stand_in keys >/dev/null
f=$H/.local/state/omarchy/monitors/workspaces
if [ -f "$f" ] && awk -F'\t' '$1 != 0' "$f" | grep -q .; then
  echo "FAIL: the bar would label a monitor with another block of ten:"; cat "$f"; exit 1
fi
echo "bar blocks: $( [ -f "$f" ] && tr '\t\n' ' |' <"$f" || echo 'none (every bar labels 1-10)')"
