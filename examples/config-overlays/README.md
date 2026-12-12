# Config overlays on ordinary apps: git, tmux, cargo

Not a mod to import: a script that shows config overlays on three apps whose source ships no
user-config template, in a throwaway home folder under `$TMPDIR` (never your own).

```sh
sh examples/config-overlays/demo.sh     # needs node 20+, git, tmux, cargo, and a sandbox (bubblewrap on Linux)
```

One copy (a small repository made for the purpose), four roots, three strategies:

| App | Your file | How the overlay reaches it |
|---|---|---|
| git | `~/.config/git/config` (made if missing) | `include`: a drop-in `~/.config/git/modjolt.inc` (`alias.st = status`) hooked in with git's own `[include] path` |
| tmux | `~/.tmux.conf` (yours) | `include`: `~/.config/tmux/modjolt.conf` (`set -g mouse on`) hooked in with `source-file`; your prefix stays |
| cargo | `~/.cargo/config.toml` (yours) | `merge`: the key `alias.hi = "version"` set in your TOML; every other line kept byte for byte |

Set up with:

```sh
modjolt config overlay git ~/.config/git
modjolt config overlay tmux.conf ~/.tmux.conf
modjolt config overlay tmux ~/.config/tmux
modjolt config overlay cargo ~/.cargo
modjolt config version 'git --version; tmux -V; cargo --version' --match '(git version \S+\n\S+ \S+\ncargo \S+)'
modjolt config overlay-file git/modjolt.inc include --into git/config --format git
modjolt config overlay-file tmux/modjolt.conf include --into tmux.conf --format tmux
modjolt config overlay-file cargo/config.toml merge
```

The checks run isolated against the copy, with the real apps reading the copy's files
(`git config --file`, a private tmux server, `CARGO_HOME=<copy>/cargo cargo hi`). The script then
shows: the plan (`modjolt use --overlay --preview`, nothing written), a process killed after two of
five files and put back byte for byte by the next command, the installed overlay read by the real
apps, an undo refused because the user changed a key ModJolt set, and an undo that keeps the user's
own later edits and removes everything ModJolt added.

Verified on Debian 13 aarch64 (git 2.47.3, tmux 3.5a, cargo 1.85.1, bubblewrap). See
`docs/PLATFORMS.md` (config overlays) for every strategy and safety rule.
