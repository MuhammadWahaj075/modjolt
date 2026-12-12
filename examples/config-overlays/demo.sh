#!/bin/bash
# Config overlays on three ordinary apps, end to end, in a throwaway home folder (never yours):
#   git   (~/.config/git/config: a drop-in hooked in with git's own [include])
#   tmux  (~/.tmux.conf, the user's own: a drop-in hooked in with source-file)
#   cargo (~/.cargo/config.toml, the user's own TOML: one key set, every other line kept)
# For each: the app as it is (stock), with the overlay (the real app reads it), the user's own later
# edit kept by undo, undo back to exactly the files before, and recovery after a process killed part
# way through an install. Needs: node 20+, git, tmux, cargo, a sandbox (bubblewrap on Linux).
#   sh examples/config-overlays/demo.sh            (from the engine's folder)
set -euo pipefail
ENGINE=$(cd "$(dirname "$0")/../.." && pwd -P)
T=$(mktemp -d "${TMPDIR:-/tmp}/modjolt-overlay-demo.XXXXXX")
export HOME="$T/home" XDG_CONFIG_HOME="$T/home/.config" MODJOLT_STATE_HOME="$T/state" MODJOLT_UNTRUSTED_HOME="$T/zones" APEX_HOME="$T/home/modjolt" MODJOLT_OPERATOR_SIMULATION=
mkdir -p "$HOME"
mj() { node "$ENGINE/bin/modjolt.mjs" "$@"; }
G=(git -c user.name=demo -c user.email=demo@example.invalid -c commit.gpgsign=false)
pass() { printf '  PASS %s\n' "$*"; }
fail() { printf '  FAIL %s\n' "$*"; exit 1; }
sum() { (cd "$HOME" && for f in "$@"; do if [ -e "$f" ]; then sha256sum "$f"; else echo "absent $f"; fi; done); }
app() { # an empty repository the mods add the configuration to (none of these apps ships a user template)
  local up="$T/upstream/$1"; mkdir -p "$up"; (cd "$up" && git init -q -b main && echo "$1 settings" > README.md && git add -A && "${G[@]}" commit -qm v1 && git tag v1.0)
  mj get "$up" --ref v1.0 >/dev/null; cd "$APEX_HOME/$1"
}

# the user's own configuration, as it was before ModJolt
printf 'set -g prefix C-a\n' > "$HOME/.tmux.conf"
mkdir -p "$HOME/.cargo"; printf '[build]\njobs = 2 # mine\n\n[alias]\nb = "build"\n' > "$HOME/.cargo/config.toml"
FILES=(.config/git/config .config/git/modjolt.inc .tmux.conf .config/tmux/modjolt.conf .cargo/config.toml)
STOCK=$(sum "${FILES[@]}")
echo "== stock"
[ -z "$(git -C "$T" config --get alias.st || true)" ] && pass "git: no alias st" || fail "git alias exists already"
tmux -L mjdemo new-session -d; [ "$(tmux -L mjdemo show -gv mouse)" = off ] && pass "tmux: mouse off, prefix $(tmux -L mjdemo show -gv prefix)" || fail "tmux mouse"; tmux -L mjdemo kill-server
cargo hi >/dev/null 2>&1 && fail "cargo hi exists" || pass "cargo: no alias hi"

echo "== one copy, three apps"
app prefs
mj config overlay git '~/.config/git' >/dev/null
mj config overlay tmux.conf '~/.tmux.conf' >/dev/null
mj config overlay tmux '~/.config/tmux' >/dev/null
mj config overlay cargo '~/.cargo' >/dev/null
mj config version 'git --version; tmux -V; cargo --version' --match '(git version \S+\n\S+ \S+\ncargo \S+)' >/dev/null
mj config overlay-file git/modjolt.inc include --into git/config --format git >/dev/null
mj config overlay-file tmux/modjolt.conf include --into tmux.conf --format tmux >/dev/null
mj config overlay-file cargo/config.toml merge >/dev/null
mj new everyday "git st, tmux mouse, cargo hi" >/dev/null
# the checks run isolated, against the copy only: the real apps read the copy's files
mj check add git-alias 'test "$(git config --file git/modjolt.inc --get alias.st)" = status' >/dev/null
mj check add tmux-mouse 'tmux -L chk -f tmux/modjolt.conf new-session -d && test "$(tmux -L chk show -gv mouse)" = on; r=$?; tmux -L chk kill-server; exit $r' >/dev/null
mj check add cargo-alias 'CARGO_HOME="$PWD/cargo" cargo hi | grep -q "^cargo "' >/dev/null
mkdir -p git tmux cargo
printf '[alias]\n\tst = status\n' > git/modjolt.inc
printf 'set -g mouse on\n' > tmux/modjolt.conf
printf '[alias]\nhi = "version"\n' > cargo/config.toml
mj save | grep -q VERIFIED && pass "save: VERIFIED (checks failed without the mod, passed with it, isolated)" || { mj status; fail "not verified"; }
mj config version --pin >/dev/null

echo "== the plan, before anything is written"
mj use --overlay --preview | sed 's/^/    /'
[ "$(sum "${FILES[@]}")" = "$STOCK" ] && pass "preview wrote nothing" || fail "preview wrote"

echo "== killed part way through the install"
set +e; MODJOLT_TEST_OVERLAY_FAIL=2:kill mj use --overlay >/dev/null 2>&1; set -e
[ "$(sum "${FILES[@]}")" != "$STOCK" ] && pass "killed after 2 of 5 files (half written)" || fail "nothing written before the kill"
mj status | grep -q 'did not finish' && pass "the next command put every file back" || fail "no recovery"
[ "$(sum "${FILES[@]}")" = "$STOCK" ] && [ ! -e "$HOME/.config/git" ] && pass "files byte-identical to stock, folders it made gone" || fail "not as before"

echo "== installed"
mj use --overlay >/dev/null
[ "$(git -C "$T" config --get alias.st)" = status ] && pass "git reads alias.st through [include]" || fail "git alias"
mkdir -p "$T/repo" && (cd "$T/repo" && git init -q -b main && git st | grep -q 'No commits yet') && pass "git st runs git status" || fail "git st"
tmux -L mjdemo new-session -d; [ "$(tmux -L mjdemo show -gv mouse)" = on ] && [ "$(tmux -L mjdemo show -gv prefix)" = C-a ] && pass "tmux: mouse on, the user's prefix C-a kept" || fail "tmux"; tmux -L mjdemo kill-server
cargo hi | grep -q '^cargo ' && pass "cargo hi = cargo version" || fail "cargo alias"
grep -q '^jobs = 2 # mine$' "$HOME/.cargo/config.toml" && grep -q '^b = "build"$' "$HOME/.cargo/config.toml" && pass "cargo: the user's own lines kept" || fail "cargo lines"

echo "== the user edits; undo keeps it, conflicting edits are refused"
printf 'set -g history-limit 5000\n' >> "$HOME/.tmux.conf"
sed -i 's/^jobs = 2 # mine$/jobs = 6 # mine/' "$HOME/.cargo/config.toml"
sed -i 's/^hi = "version"$/hi = "help"/' "$HOME/.cargo/config.toml"
BEFORE=$(sum "${FILES[@]}")
if mj use --off > "$T/off.txt" 2>&1; then fail "undo did not refuse"; fi
grep -q 'alias.hi was changed since ModJolt set it' "$T/off.txt" && [ "$(sum "${FILES[@]}")" = "$BEFORE" ] && pass "undo refused (the user changed alias.hi), nothing changed" || { cat "$T/off.txt"; fail "conflict"; }
sed -i 's/^hi = "help"$/hi = "version"/' "$HOME/.cargo/config.toml"
mj use --off >/dev/null
[ "$(cat "$HOME/.tmux.conf")" = "$(printf 'set -g prefix C-a\nset -g history-limit 5000')" ] && pass "tmux.conf: ModJolt's lines gone, the user's new line kept" || fail "tmux.conf $(cat "$HOME/.tmux.conf")"
[ "$(cat "$HOME/.cargo/config.toml")" = "$(printf '[build]\njobs = 6 # mine\n\n[alias]\nb = "build"')" ] && pass "cargo: alias.hi gone, the user's jobs = 6 kept" || fail "cargo $(cat "$HOME/.cargo/config.toml")"
[ ! -e "$HOME/.config/git" ] && [ ! -e "$HOME/.config/tmux" ] && pass "files and folders ModJolt added are gone" || fail "left behind"
cargo hi >/dev/null 2>&1 && fail "cargo hi still there" || pass "cargo: no alias hi again"
echo "== all passed (throwaway home: $T)"
