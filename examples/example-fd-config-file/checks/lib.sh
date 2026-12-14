# Shared set-up for the config-file checks. Sourced, not run.
# Everything lives in one temporary folder; HOME and XDG_CONFIG_HOME point into it,
# so the real home folder is never read or written.
set -eu
FD="${FD_BIN:-$APEX_BUILD/target/release/fd}"
[ -x "$FD" ] || { echo "fd binary not found at $FD"; exit 2; }
T="$(mktemp -d "${TMPDIR:-/tmp}/fdcfg.XXXXXX")"
trap 'rm -rf "$T"' EXIT
export HOME="$T/home" XDG_CONFIG_HOME="$T/xdg"
unset FD_CONFIG_PATH FD_NO_CONFIG LS_COLORS || true
export NO_COLOR=1
mkdir -p "$HOME" "$XDG_CONFIG_HOME/fd" "$T/tree/sub/deep" "$T/outside"
: > "$T/tree/visible.txt"
: > "$T/tree/.hidden.txt"
: > "$T/tree/sub/deep/far.txt"
: > "$T/outside/linked.txt"
ln -s "$T/outside" "$T/tree/link"
CFG="$XDG_CONFIG_HOME/fd/config"
# run fd inside the tree, sorted output
run() { (cd "$T/tree" && "$FD" "$@" | LC_ALL=C sort); }
STOCK='link
sub/
sub/deep/
sub/deep/far.txt
visible.txt'
fail() { echo "FAIL: $*"; exit 1; }
same() { # same <label> <expected> <actual>
  [ "$2" = "$3" ] || { echo "FAIL: $1"; echo "--- expected"; echo "$2"; echo "--- got"; echo "$3"; exit 1; }
  echo "ok: $1"
}
