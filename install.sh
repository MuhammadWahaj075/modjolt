#!/bin/sh
# Installs this release for the current user only: no sudo, no shell profile edits,
# nothing outside ~/.local (or $XDG_DATA_HOME) and the agent's own skills folder.
#
#   ./install.sh                 install or upgrade (the previous version is kept for rollback)
#   ./install.sh --uninstall     remove what this installer placed; app copies, mods, exports and approvals stay
#
# Run it from inside the unpacked release folder, after checking the archive's SHA-256
# against the SHA256SUMS published with the release.
set -eu

NAME=modjolt
MARK="# made by the $NAME installer"
HERE=$(cd "$(dirname "$0")" && pwd)
DATA="${XDG_DATA_HOME:-$HOME/.local/share}/$NAME"
BINDIR="${MODJOLT_BIN_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*"; }
fail() { printf '✗ %s\n' "$1" >&2; [ -n "${2:-}" ] && printf 'NEXT: %s\n' "$2" >&2; exit 1; }
ours() { [ -f "$1" ] && grep -q "$MARK" "$1" 2>/dev/null; }

if [ "${1:-}" = "--uninstall" ]; then
  # the installed version removes what its setup placed (skills, guide sections, app-folder notes) and
  # lists what it keeps; an installation from before the rename has only bin/apex.mjs
  for e in modjolt.mjs apex.mjs; do
    if [ -f "$DATA/current/bin/$e" ]; then node "$DATA/current/bin/$e" setup --off || true; break; fi
  done
  # the commands this installer made (any version); a command of that name from anything else stays
  for c in "$NAME" apex; do
    if ours "$BINDIR/$c"; then rm -f "$BINDIR/$c"; say "removed $BINDIR/$c"; fi
  done
  if [ -d "$DATA" ]; then rm -rf "$DATA"; say "removed $DATA (ModJolt's program files, and the previous version kept for rollback)"; fi
  say "✓ ModJolt is uninstalled. Nothing besides the items listed above was changed."
  exit 0
fi

# ---- what this release needs ----------------------------------------------------------
[ -f "$HERE/bin/modjolt.mjs" ] && [ -f "$HERE/package.json" ] || fail "run this from inside the unpacked release folder" "cd <the unpacked folder> && ./install.sh"
VERSION=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' "$HERE/package.json" | head -1)
[ -n "$VERSION" ] || fail "cannot read the version of this release"

command -v node >/dev/null 2>&1 || fail "Node.js 20 or newer is needed and was not found" "install Node.js (https://nodejs.org, or your package manager), then run ./install.sh again"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js 20 or newer is needed; this machine has $(node --version)" "upgrade Node.js, then run ./install.sh again"
command -v git >/dev/null 2>&1 || fail "git is needed and was not found" "install git (macOS: xcode-select --install), then run ./install.sh again"
case "$(uname -s)" in
  Darwin|Linux) ;;
  *) fail "this release supports macOS and Linux; $(uname -s) is not supported" ;;
esac

mkdir -p "$DATA" 2>/dev/null && [ -w "$DATA" ] || fail "cannot write to $DATA" "set XDG_DATA_HOME to a folder you can write, then run ./install.sh again"
mkdir -p "$BINDIR" 2>/dev/null && [ -w "$BINDIR" ] || fail "cannot write to $BINDIR" "set MODJOLT_BIN_DIR to a folder on your PATH that you can write, then run ./install.sh again"

# ---- the files: copied aside, then moved into place in one step ----------------------
DIR="$VERSION"
if [ -d "$DATA/$VERSION" ] && cmp -s "$HERE/package.json" "$DATA/$VERSION/package.json" && diff -rq "$HERE/src" "$DATA/$VERSION/src" >/dev/null 2>&1; then
  say "  $NAME $VERSION is already installed; checking the rest"
else
  # a folder already in use is never deleted or overwritten: different files of the same
  # version go into a folder of their own
  [ -e "$DATA/$VERSION" ] && DIR="$VERSION-$(date +%s)"
  TMP="$DATA/.incoming-$$"
  rm -rf "$TMP"
  mkdir -p "$TMP"
  for f in bin src skill examples spec docs catalog.json package.json README.md LICENSE NOTICE SECURITY.md CHANGELOG.md CONTRIBUTING.md install.sh; do
    [ -e "$HERE/$f" ] && cp -R "$HERE/$f" "$TMP/"
  done
  mv "$TMP" "$DATA/$DIR"
fi
CUR=$(readlink "$DATA/current" 2>/dev/null || true)
# the version to roll back to: the one in use before, or, when the same one is installed
# again, the one recorded the last time
if [ -n "$CUR" ] && [ "$CUR" != "$DIR" ]; then PREV="$CUR"; printf '%s\n' "$CUR" > "$DATA/.previous"; else PREV=$(cat "$DATA/.previous" 2>/dev/null || true); fi
# switch "current" with one rename, so a command started meanwhile runs one version or the other
node -e 'const fs=require("fs");const [v,d]=process.argv.slice(1);const t=d+"/.current-"+process.pid;try{fs.rmSync(t,{force:true})}catch{};fs.symlinkSync(v,t);fs.renameSync(t,d+"/current")' "$DIR" "$DATA"
# keep the version before for rollback, remove older ones
for d in "$DATA"/*; do
  [ -L "$d" ] && continue          # "current" itself: never followed
  [ -d "$d" ] || continue
  v=$(basename "$d")
  [ "$v" = "$DIR" ] || [ "$v" = "$PREV" ] || rm -rf "$d"
done

# ---- the commands: never replacing a program that is not ours -------------------------
# 'modjolt' is the command. 'apex' is only kept up to date where an earlier version of this installer
# made it (same mark), so existing scripts keep working; it is never created on a new installation,
# and an 'apex' from anything else is never touched.
launcher() {
  printf '#!/bin/sh\n%s\nexec node "%s/current/bin/modjolt.mjs" "$@"\n' "$MARK" "$DATA" > "$1.tmp.$$"
  chmod 755 "$1.tmp.$$"
  mv -f "$1.tmp.$$" "$1"
}
f="$BINDIR/$NAME"
if [ -e "$f" ] && ! ours "$f"; then
  fail "$f exists and was not made by this installer; it was left alone" "rename or remove it yourself, or set MODJOLT_BIN_DIR to another folder on your PATH, then run ./install.sh again"
fi
launcher "$f"
made=" $NAME"
if ours "$BINDIR/apex"; then launcher "$BINDIR/apex"; made="$made (and 'apex', made by an earlier version, kept up to date for your existing scripts)"; fi

say "✓ $NAME $VERSION installed for $(id -un) in $DATA${PREV:+ (previous: $PREV, kept for rollback)}"
say "  commands:$made  in $BINDIR"
case ":$PATH:" in
  *":$BINDIR:"*) ;;
  *) say "  ! $BINDIR is not on your PATH. Add this line to your shell profile, then open a new terminal:"
     say "      export PATH=\"$BINDIR:\$PATH\"" ;;
esac

if [ "$(uname -s)" = Linux ]; then
  say "  Linux: someone else's mods need bubblewrap 0.8 or later and unprivileged user namespaces (Ubuntu 23.10 to 24.04: an AppArmor"
  say "  profile first), and browser checks a Chromium or Chrome that is not a snap. WSL2 is not supported. Check this machine: modjolt doctor"
  say "  (details: docs/PLATFORMS.md)"
fi

# ---- teach the agents installed here (only files this tool owns) ----------------------
node "$DATA/current/bin/modjolt.mjs" setup
