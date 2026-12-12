# Guard: Hyprland itself reads the whole configuration (Omarchy's defaults and ~/.config/hypr) without
# an error (hyprctl configerrors would be empty), and it loads under the stand-in without an error.
. "$MODJOLT_CHECKS/lib.sh"
out=$(private Hyprland --verify-config -c "$H/.config/hypr/hyprland.lua" 2>&1 || true)
echo "$out" | grep -v 'DEBUG' | tail -5
echo "$out" | grep -qx 'config ok' || { echo "FAIL: Hyprland reports configuration errors"; exit 1; }
stand_in binds >/dev/null
