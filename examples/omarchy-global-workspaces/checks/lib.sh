# Shared by the checks. Runs from the Omarchy copy's root (the app at the pinned commit, with the mod).
# Everything happens in a private home under $TMPDIR: the copy's user-config template (config/) is
# copied there as ~/.config, Omarchy's code is the copy itself ($OMARCHY_PATH), and no variable of the
# user's session reaches anything (env -i). ModJolt runs this isolated: the real home, /run (the
# session's Hyprland and D-Bus sockets) and the network are closed to it.
set -eu
APP=$(pwd -P)
LUA=$(command -v lua5.5 || command -v lua || true)
[ -n "$LUA" ] || { echo "needs Lua 5.5 (the version Hyprland embeds): pacman -S lua"; exit 2; }
case "$("$LUA" -v 2>&1)" in *"Lua 5.5"*) ;; *) echo "needs Lua 5.5, found: $("$LUA" -v 2>&1)"; exit 2 ;; esac
command -v Hyprland >/dev/null || { echo "needs Hyprland"; exit 2; }
T=$(mktemp -d "${TMPDIR:-/tmp}/omarchy-check.XXXXXX")
H=$T/home
mkdir -p "$H/.config" "$H/.local/state/omarchy/monitors" "$T/run"
chmod 700 "$T/run"
cp -R "$APP/config/hypr" "$H/.config/hypr"
# as Omarchy left it for someone who used its per-monitor workspaces with two monitors
printf '0\tVirtual-1\tLab Virtual-1\n1\tPROBE-2\tLab PROBE-2\n' >"$H/.local/state/omarchy/monitors/workspaces"
private() { env -i PATH=/usr/bin:/bin LANG=C.UTF-8 HOME="$H" OMARCHY_PATH="$APP" XDG_RUNTIME_DIR="$T/run" "$@"; }
# stand_in <scenario> [NAME=value ...]
stand_in() { s=$1; shift; private "$@" "$LUA" "$MODJOLT_CHECKS/stand-in.lua" "$s"; }
