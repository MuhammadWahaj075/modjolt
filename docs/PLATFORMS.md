# Platforms and ecosystems

What ModJolt supports for **someone else's mod** (imported, not made on this machine), where every install, build, check and test runs isolated. Your own mods in an app nobody else's code has touched install as you do, without the two-step rule.

**verified**: run end to end on this platform with the real CLI (install in two isolated steps, build, checks, the app's own tests, undo or abort) and covered by `test/profiles.test.mjs`.
In these runs the person's approval of the imported mod was not given (only a person can). The isolated path was exercised with the project marked as having run someone else's code, which takes exactly the same install, build and check steps, and the copy in use was made from such a project without mods.

**builds only**: install, build and checks work; a later step is known not to.
**not supported**: refused (fails closed, nothing runs) or never tried.

## Support matrix (the cross-platform release candidate, merged head)

Test suite: `node --test test/*.test.mjs` (134 tests) on the code of the merged head. **VM-verified** means run on that system in a virtual machine (Lima; Omarchy in QEMU) by the maintainers, never by a user and never on its real hardware. A person's approval was never given in these runs (only a person can): approvals in the suite are the tests' simulated ones, and the end-to-end runs stop where a person would approve.

| System | Arch | Sandbox | VM-verified on this head | Needs real hardware or a user |
|---|---|---|---|---|
| macOS (the maintainers' Mac, not a VM) | Apple silicon | `sandbox-exec` | suite: 130 pass, 0 fail, 4 skip (Linux only). End to end: NextChat 1d3dc331 own mod with `yarn build`, VERIFIED; cookiecutter v2.7.1 (uv) and jrnl v4.6 (Poetry lock) own mods VERIFIED, made the command in use with `use --link` and run | other Macs and macOS versions; Intel Macs (not tested) |
| Debian 13, Lima | aarch64 | bubblewrap 0.12.0 | suite: 131 pass, 0 fail, 3 skip. End to end: json-server (own mod, save VERIFIED, undo); reveal.js 6.0.2 with the published `modjolt/revealjs-default-background` (import from its commit link stops for the person's approval; an agent's approve is refused; the same pinned code as an own mod: VERIFIED with its two browser checks); fd v10.5.2 (Rust, built, VERIFIED, undo) | a desktop session; real hardware |
| Fedora 45, SELinux enforcing, Lima | aarch64 | bubblewrap 0.13.1 | suite: 131 pass, 0 fail, 3 skip; json-server end to end; Chromium's own sandbox active | a desktop session; real hardware |
| Ubuntu 26.04, Lima | aarch64 | bubblewrap 0.11.1 (its `bwrap-userns-restrict` profile) | suite: 121 pass, 0 fail, 13 skip (9 need uv, not installed there; browser checks refused: Chromium is a snap only); json-server end to end | a desktop session; real hardware; Ubuntu 25.04 and 25.10 not checked |
| Ubuntu 24.04, defaults, Lima | aarch64 | none: AppArmor restricts user namespaces | **fails closed**, as intended: suite 84 pass, 30 fail, 20 skip; each failure is a refusal "this machine has no sandbox" with the reason, or a later step of the same test that needs what was refused; `modjolt doctor` names the setting | the AppArmor profile below on a real install |
| Debian 13, Lima, emulated | x86_64 | bubblewrap 0.12.0 | not re-run on this head (the run was cut short); the previous run of the xplat-profiles branch passed (rows below) | real x86_64 hardware |
| Arch Linux, Lima, emulated | x86_64 | bubblewrap 0.13.1 | not re-run on this head (the run was cut short); the previous run of the xplat-profiles branch passed (rows below) | real x86_64 hardware |
| Omarchy (Try Omarchy `edge`, QEMU) | aarch64 | bubblewrap 0.13.1 | the `global-workspaces` overlay exported with its settings, imported into a fresh home: the approval shows the file-by-file plan and was not given; the same change as the user's own mod: VERIFIED, written into a throwaway `~/.config`, undone byte for byte | a real Hyprland session, monitors and docks, GPUs; x86_64 and the stable channel |
| Linux desktops with a graphical session (GNOME, KDE, Hyprland), other distributions | | | not verified | real hardware or users: Wayland/X11 sockets, a desktop's D-Bus, Flatpak and portal FUSE mounts |
| WSL2 | | | **not supported** | not tested; see below |
| Windows (native) | | | **not supported** | no sandbox ModJolt can use; fails closed |

## macOS (Apple silicon, `sandbox-exec`)

| Ecosystem | Needs | Status | Notes |
|---|---|---|---|
| npm, pnpm, Yarn | the app's lock file | verified | unchanged: download with install scripts off, then scripts with no network |
| Go | `go.mod` + `go.sum` | verified (gotify/server v3.2.0, cgo + SQLite) | download: `go mod download` with `GOFLAGS=-mod=readonly`, `GOTOOLCHAIN=local`, `GOWORK=off`, `GOENV=off`, default proxy, checksum database on. Offline: `go mod verify` with `GOPROXY=off`. Builds/checks/tests: `GOPROXY=off GOTOOLCHAIN=local GOFLAGS=-mod=readonly` |
| Rust | `Cargo.toml` + `Cargo.lock` | verified (sharkdp/fd v10.5.2) | download: `cargo fetch --locked` (downloads only; build scripts and proc macros run only when compiling). Offline: `cargo fetch --locked --offline`. Builds/checks/tests: `CARGO_NET_OFFLINE=true`, the default toolchain's own `cargo`/`rustc` (never the rustup proxy, so a `rust-toolchain` file cannot choose or download a toolchain) |
| Python with uv | `pyproject.toml` + `uv.lock`, `uv` and a system Python installed | verified (cookiecutter v2.7.1) | download: `uv sync --frozen --no-build --no-install-workspace` (wheels only, nothing built) plus the wheels of the `[build-system]` back end. Offline: `uv sync --frozen --offline` builds the project and any source-only package. `modjolt use --link`: see "Python in the copy you run" below |
| Python with Poetry | `poetry.lock` (any lock version), `uv` and a system Python | verified on macOS and Debian 13 (jrnl v4.6: lock 2.1, 91 packages, one built from source; its 695 tests) | `modjolt config install "python-lock poetry.lock"` (guessed). Poetry itself never runs: ModJolt reads the lock (groups that are not optional, Poetry's markers), refuses non-PyPI sources and files without SHA-256, and writes hashed requirements. Download: wheels with `uv pip install --no-build --require-hashes`; source-only packages fetched and hash-checked by ModJolt's script; build back-end wheels. Offline: source packages, then the app (`poetry-core`) |
| Python with pip requirements | `requirements*.txt` with every requirement `name==version` and `--hash=sha256:` (pip-compile/uv `--generate-hashes`), nested `-r` inside the app | verified on macOS and Debian 13 (aws-sam-cli v1.175.0, `requirements/reproducible-mac.txt` / `reproducible-linux.txt`, 82 packages; 116 of its unit tests that need no test-only packages, which its hashed files do not pin) | `modjolt config install "python-lock <file> [<file>…] [--no-project] [--python 3.13]"`. The app itself is installed when it is a package (`[build-system]` or `setup.py`), unless `--no-project`. Refused: unhashed or unpinned requirements (not installed as unverified), `-e`, URL, git and path requirements, `--index-url` to another host, `--extra-index-url`, `--find-links`, `--trusted-host`, `-c`, `--no-binary :all:` |
| Python with PDM, PEP 751 | `pdm.lock`, `pylock.toml` | unit-tested only | the same steps; PDM's per-package markers, every locked group; `pylock.toml`: every dependency group, no extras, the project itself (`directory = "."`) installed as the app. Git, local, URL and other-index packages refused |
| Python without a hashed lock | unhashed `requirements.txt`, `setup.py`, unlocked `pyproject.toml` | not supported | nothing pins and hashes what would be fetched, and pip or Poetry would build a source package (running its code) while downloading |
| No dependencies (shell scripts, config) | nothing | verified | no install step; checks still isolated |
| Anything else (Ruby, PHP, Java, .NET, `make deps`, …) | | not supported | fails closed with the list above |

Web frameworks that write a `package.json` into what they build (Next.js `.next/` and `.next/standalone/`, Nuxt and every Nitro app `.output/server/`, others) build isolated as they are: a build may write that one file name inside a build-output folder git ignores (see SECURITY.md, "Build-output folders"). Verified on macOS: NextChat (ChatGPTNextWeb/NextChat at 1d3dc331, Next.js 14.1.1) with its own `yarn build` (standalone output), checks, save and the copy in use (`modjolt use --link`, served and fetched); the Nuxt 4 starter (nuxt/starter at 8ab4b39) with `npm run build` and a check that serves `.output/server/index.mjs`.

Refused in every ecosystem: a mod that changes package-manager configuration (`.npmrc`, `.yarnrc*`, `.cargo/config(.toml)`, `rust-toolchain(.toml)`, `go.work`, `uv.toml`, `pip.conf`, `.python-version`, …), such files git does not track found in the app, and dependency sources other than the public registries added by a mod (Go `replace` to a folder; Cargo git, other registries, `[patch]`, paths leading out of the app; uv git, path, URL sources and index settings; in Poetry, PDM, pylock and requirements files any of those, checked over the whole file at every install).

### Python locks other than uv.lock (`python-lock`)

Poetry, PDM and pip are never run: Poetry and PDM load plugins and the project's code, and pip builds a source package to learn its dependencies while it downloads. ModJolt reads the lock with its own strict TOML and requirements reader (`src/pylock.mjs`), refuses anything that is not a pinned PyPI file with a SHA-256, and writes one hashed requirement per package, the settings and the script both steps run into `.apex/tmp/pylock/`, where no isolated step can write.

1. **Download** (network, nothing built or run): a new `.apex/venv` for a system Python ModJolt picked (`--python 3.13`, else the app's `requires-python` or Poetry's `python = "^3.x"`); every package with a wheel for it installed with `uv pip install --no-build --no-deps --require-hashes --no-config --index-url https://pypi.org/simple`; packages with no usable wheel (or whose lock names only the source file, as with pip-compile's `--no-binary`) downloaded by ModJolt's script from `files.pythonhosted.org` and checked against the lock's SHA-256 (only their `pyproject.toml` is read, for the build back end); the wheels of each build back end into throwaway environments. A hash no file on PyPI has stops here: nothing is installed.
2. **Offline** (no network): each source package built by uv from the downloaded file itself (hash checked again), then the app by its own build back end (editable in the working copy; for the copy in use not editable, files copied, for the recorded interpreter).

The copy you run is sealed as below. Requirements files made for one platform (`requirements-mac.txt`) are only installable where their wheels fit; markers are evaluated by uv. Not verified: build back ends that need a compiler (C extensions built from source work as far as the toolchain in the sandbox allows); Poetry locks before 2.1 (unit-tested: their markers are combined from the dependents and may install slightly more than Poetry would).

### Python in the copy you run

For a uv.lock or a `python-lock` app alike. A virtual environment cannot be sealed as it is: its `python` is a link to an interpreter outside the copy, and its scripts name the folder they were installed in. The seal still refuses every link that leads out of the copy; instead, for an app someone else's code ran in, the copy you run keeps no environment:

- Before anything isolated runs, ModJolt picks the interpreter itself: a system Python (`uv python find --no-managed-python --no-project --no-config`, nothing downloaded; never one uv downloaded or manages, never one a file in the app names), for the version the install command asks for (`--python 3.13`) or the app's `requires-python`. It records its real path, version and SHA-256 next to the copy (`python.json`).
- The isolated install builds for exactly that interpreter (`--python <its path>`), installs the app as a package instead of a link back to its folder (`--no-editable`) and copies files instead of linking them to the cache (`--link-mode=copy`).
- Only `site-packages` is sealed, without compiled files, and every file in it must be listed with its SHA-256 and size in the RECORD of the package that installed it: a file no package lists (a planted `.pth`, `sitecustomize.py`) stops the seal.
- The programs in `.apex/venv/bin/` (`python`, and each console script the packages declare) are written by ModJolt: shell scripts that check the interpreter's SHA-256 every time (a changed or removed Python is refused; `modjolt use --link` makes the copy again) and start it with `-I -S -B`: no `PYTHON*` variables, no user or system site folder, no `.pth` file processed and no `sitecustomize` imported (even ones a package ships), not the current folder on the path, no bytecode written into the copy. The copy's `site-packages` comes after the standard library.

Limits: a package that needs a `.pth` file to work (a few namespace packages, some plugins) fails visibly; `sys.prefix` is the interpreter's, not an environment's; the sealed `python` runs a module (`-m`), code (`-c`) or a script, not the interactive prompt. Your own app in a project no one else's code ran in keeps its ordinary environment.

Python packages with no wheel for the chosen interpreter stop the download step (nothing is built there). Pick a Python they have wheels for: `modjolt config install "UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen --python 3.13"`.

Known, not specific to an ecosystem: `modjolt test` cannot write `$MODJOLT_BUILD`, so a test command that puts its output there (the guessed Rust one) fails; use a target folder in `$TMPDIR`.

### The browser for checks on macOS

Chrome runs under ModJolt's seatbelt profile with its own sandbox off (it cannot start inside another seatbelt profile; it stops with a trap). Every Chrome process is confined by that profile: reads closed outside the OS, applications, toolchains, the project and its zone; writes only the project and its zone; network only this Mac (loopback and the Mac's own addresses; no other machine, no name lookups, no local sockets); no keychain (`SecurityServer`, `securityd`), pasteboard, Apple events or screen-recording services. It keeps LaunchServices and WindowServer, without which Chrome does not start. Checks, builds, installs and tests have neither (no screen capture). Measured by `test/browser-macos.test.mjs`; details in SECURITY.md (Known limits).

## Intel Macs

Not tested. Nothing in the profiles is specific to Apple silicon.

## Linux (bubblewrap)

The same profiles and the same two install steps as on macOS, isolated by bubblewrap. ModJolt checks the sandbox before trusting it: it starts bubblewrap with the exact flags every step uses, and inside it a canary must find ModJolt's own state unreadable, no write outside the app reaching the disk, no network interface but loopback, no D-Bus, session, name-lookup or X11 socket, and on WSL no Windows program starting. If any of that fails, there is no sandbox: someone else's mods are refused, with the reason (`modjolt doctor` prints it).

| Where | Arch, kernel | bubblewrap | Status | Notes |
|---|---|---|---|---|
| Debian 13 (trixie), Lima VM | aarch64, 6.12 | 0.12.0 | verified (VM) | npm/pnpm (json-server v1.0.0-beta.15), Go (gotify/server v3.2.0, cgo + SQLite, Go 1.26.12), Rust (fd v10.5.2, rustup 1.91.0), Python with uv (cookiecutter v2.7.1 with Debian's Python 3.13.5 and uv 0.10.9 from its release, SHA-256 checked; the copy you run included), Python from other locks with `python-lock` (jrnl v4.6 from `poetry.lock`, aws-sam-cli v1.175.0 from `requirements/reproducible-linux.txt`; Python 3.13.5, own mod in the sealed copy in use), a shell app; test suite and Linux canaries pass |
| Ubuntu 24.04, Lima VM, defaults | aarch64, 6.8 | 0.9.0 | fails closed (VM) | AppArmor restricts unprivileged user namespaces (`kernel.apparmor_restrict_unprivileged_userns = 1`): no sandbox, reason shown, nothing of someone else's code runs; browser checks refused with the reason (`modjolt doctor`) |
| Ubuntu 24.04 with an AppArmor profile for bubblewrap | aarch64, 6.8 | 0.9.0 | canaries pass (VM) | the profile below; full e2e not run there |
| Fedora 45 (SELinux enforcing), Lima VM | aarch64, 7.2 | 0.13.1 | verified (VM) | test suite (131 pass, 3 skip on the merged head) and json-server v1.0.0-beta.15 e2e (pnpm, two isolated install steps, checks, undo); no SELinux denials; Chromium is `chromium-browser` |
| Ubuntu 26.04, Lima VM, defaults | aarch64, 7.0 | 0.11.1 | verified (VM) | works with no extra setup: `apparmor_restrict_unprivileged_userns = 1`, but the distribution's own `bwrap-userns-restrict` AppArmor profile lets bubblewrap make its namespaces; test suite and e2e pass; Chromium is a snap only, so browser checks fail closed |
| Debian 13, Lima VM, emulated (QEMU TCG) | x86_64, 6.12 | 0.12.0 | verified (VM) | test suite and e2e pass (about 10× slower than native); Go and Rust profiles covered by the suite only, not built there |
| Arch Linux (cloud image 2026-12-01), Lima VM, emulated | x86_64, 7.3 | 0.13.1 | verified (VM) | test suite and e2e pass (pacman's bubblewrap, chromium, expect); the closest image to Omarchy's base, without its desktop |
| laptops and desktops with a graphical session, other distributions | | | not verified | needs real hardware or users (Wayland/X11 sockets, a desktop's D-Bus, Flatpak/portal FUSE mounts) |
| WSL2 | | | not supported | never run on Windows; what is implemented is below |

Ubuntu 23.10 to 24.04 (Ubuntu 26.04 ships and loads `bwrap-userns-restrict`, which already does this; 25.04 and 25.10 not checked): allow user namespaces for bubblewrap alone (not system-wide) with `/etc/apparmor.d/bwrap`:

    abi <abi/4.0>,
    include <tunables/global>
    profile bwrap /usr/bin/bwrap flags=(unconfined) {
      userns,
      include if exists <local/bwrap>
    }

then `sudo apparmor_parser -r /etc/apparmor.d/bwrap`. Steps still cannot make user namespaces of their own (bubblewrap's `--disable-userns`).

What a step gets on Linux, compared with macOS:

- **Closed and read-only** (an empty folder; a write there fails as on macOS): `/home`, `/root`, `/media`, `/mnt`, `/run` (all of it: D-Bus, `/run/user`, the container engine's socket, systemd-resolved's name lookups, ssh), `/var/tmp`, `/var/mail`, and every mount of a file system that holds people's files wherever it is mounted (9p, drvfs, virtiofs, NFS, SMB, FUSE, removable drives), read from `/proc/self/mountinfo`. The app, its zone and the toolchains are mounted again on top. `/tmp` is the step's own, empty and thrown away with it.
- **Network:** none for checks, builds, tests and install scripts: a network namespace of their own, with its own loopback (so a check's server is reachable from the check; services on the machine's own localhost are not, which is stricter than macOS). No abstract sockets either.
- **Processes:** a PID namespace of their own: other processes cannot be seen or signalled, and every process a step leaves behind ends with it (on macOS such a process can outlive the check).
- **What steps may not write** (`.git`, ModJolt's records, agent instructions, package-manager configuration and, except for installs, the dependency files, at any depth; a build may write a `package.json` inside a build-output folder, decided by the same code as on macOS): existing ones are mounted read-only; bubblewrap cannot refuse a name that does not exist yet, so a new one is found when the step ends, renamed `<name>.modjolt-blocked-<time>` (never deleted) and the step fails. Until then (while the step runs) it is in the working copy. One narrow exception on Linux only: a `.github/workflows` folder inside a Rust build script's output folder (`target/…/build/<crate>/out/…/.github/workflows`), where crates copy the C sources they build as published (jemalloc's, for fd). Everything else there stays protected, inside that `.github` too: agent instructions (`AGENTS.md`, `CLAUDE.md`, `.claude/`, Copilot's files …), `.git`, package-manager configuration and dependency files. Build output (`target/`, any build script's output folder) never enters a mod: an export or import holding such a file is refused.
- **User namespaces:** refused inside steps where bubblewrap can (0.8 or later).
- **Browser for checks:** as on macOS, the check never starts the browser itself. `$CHROME` is a stand-in that asks ModJolt over a socket only that check sees; a small host process beside the check (`src/bwrap-host.mjs`) starts the system's Chromium or Chrome (the program itself, never a launcher script or a snap) in a bubblewrap sandbox of its own, with **Chromium's own sandbox on**. That sandbox has the check's reads, writes and masks (home folder, other drives, `/run` with D-Bus and Wayland, `/tmp` with X11's sockets, drvfs/WSL mounts, ModJolt's state all closed; the profile in the check's zone; no session variables, `--password-store=basic`, so no GNOME keyring or KWallet), and unlike the check it may make user namespaces, which Chromium's sandbox is built from. The check and the browser share one network namespace that holds only a loopback (the check reaches the browser's debugging port, the browser the app the check serves; nothing else). The request is checked by the same code as on macOS: a short list of switches (Puppeteer's among them), blank, `data:` and localhost pages, a profile folder only in the check's zone or project; a check's `--no-sandbox`, `--disable-setuid-sandbox`, `--no-zygote` and `--allow-file-access-from-files` are never passed on. Each browser is checked while it runs (its renderers must be in user, PID and network namespaces of their own under a seccomp-bpf filter, or it is stopped), ends when its check ends (and with the host, whatever ends it), and after 10 minutes at most. Where Chromium's sandbox cannot run (user namespaces refused, as by Ubuntu's AppArmor default), browser checks fail closed and `modjolt doctor` says why; ModJolt never starts the browser without its sandbox. Checks with network access get no browser on Linux. Without a browser, `$CHROME` prints why and exits 2.
- **Download step:** see SECURITY.md (it keeps the machine's network).

### WSL2 (not supported)

WSL2 is not supported: ModJolt has never run there. If it is run there anyway, what is implemented is this (untested):

Detected from the `WSLInterop` binfmt entry, `WSL_DISTRO_NAME` or "microsoft" in `/proc/version`. Then, on top of the above: every drvfs or 9p mount (the Windows drives, wherever `automount.root` puts them) and `/run/WSL` (the interop socket) are closed, no `WSL*` variable reaches a step, and the probe needs a file starting with "MZ" to be refused by the kernel inside the sandbox. With Windows interop on, the kernel hands such a file to Windows, outside any Linux sandbox, so ModJolt refuses to isolate there: turn interop off for the distribution (`[interop] enabled=false` in `/etc/wsl.conf`, then `wsl --shutdown`). Covered by unit tests with fixtures only; it has never run on Windows.

## Config overlays (any app's configuration; Omarchy first)

A config overlay is **application configuration**, never an operating-system modification. It changes files of the user's own app configuration under their home folder (`~/.config/<app>`, `~/.<app>rc`, `~/.cargo/config.toml`, …), with their own rights; it never writes outside the home folder, never runs as root, and never touches the app's installed files (`/usr`, `/usr/share/omarchy`, `/Applications`). That ModJolt supports an app on Linux does not mean it supports changing the operating system that app runs on.

**Roots.** `modjolt config overlay <folder or file in the copy> <~/folder or ~/file>` declares where the copy's files go; a copy can have several roots (`git` → `~/.config/git`, `tmux.conf` → `~/.tmux.conf`). The copy is the app's source at the commit of the installed version when that source ships a user-config template (Omarchy: `config/` → `~/.config`); for an app with none (git, tmux, cargo), it is any repository the mods add the configuration to (`git init` one; `modjolt get <its folder>`).

**Strategies**, one per file, chosen from the change or declared with `modjolt config overlay-file <path in the copy> <strategy>`; `modjolt use --overlay --preview` shows every file and line before anything is written, and `modjolt use --overlay` shows them again as it writes:

| Strategy | When | Undo / update |
|---|---|---|
| add | a file the mod adds (refused if the user has their own file of that name) | removed, unless the user changed it since (then refused, with the difference) |
| replace | declared: the mod's file replaces the user's | the user's file comes back, unless they changed the mod's since |
| append | the mod only adds lines at the end of a file the template has (Omarchy's `hyprland.lua`): appended to the user's own file, whatever else it holds | exactly those lines are taken out; the user's lines around them stay |
| include | declared with `--into <main file> --format git\|tmux\|kitty\|hyprland\|ssh\|lua\|alacritty`: a drop-in file, hooked into the user's main file with the app's own include line (`[include] path`, `source-file`, `include`, `source =`, `Include` at the top for ssh, `dofile`, `[general] import`) in a marked block | the block is taken out; the user's lines stay. Drop-in folders an app reads by itself (nvim `plugin/`, `conf.d/`) need no include: add |
| merge | declared, for JSON, TOML and INI: the keys the mod sets, set in the user's own file, every other line kept byte for byte. Refused when that cannot be done losslessly: JSON with comments or a layout it cannot write back, TOML arrays of tables, a value it cannot read, dotted-key tables, a key the user set to a value of their own. YAML is always refused | each key goes back to the user's value (or away); a key the user changed since is refused |
| lines | anything else the mod changes in a template file: the mod's patch applied to the user's own file (refused if it does not apply) | a three-way merge (as it was, as ModJolt wrote it, as it is now) keeps the user's later edits; where they overlap the mod's lines it refuses |

**Version.** `modjolt config version "<command>" [--match "<regex>"]` reads the installed version (the first group of the pattern, or the whole output); `--pin` records it for the copy's base. Nothing is written while another version is installed, `modjolt status` says when the installed app moved, and `modjolt use --overlay` re-runs every check before it writes (an update: `modjolt update <commit>`, `--pin`, `--preview`, `use --overlay`).

**Sharing.** `modjolt export` carries the overlay's settings in `mod.json` (`overlay`: every root, the version command, its pattern and the pin for the commit the mod was verified on, each file's strategy and `--executable` flag); `modjolt import` reads them strictly and sets them for a copy that has none, once the person approves. `modjolt approve` shows the file-by-file plan (the same as `modjolt use --overlay --preview`, with EXECUTABLE CONFIG and the version command spelled out), and the approval is bound to that plan's hash: when a root, strategy, executable flag, version command or pin changes afterwards, `modjolt use --overlay` refuses and writes nothing until the person approves the plan as it is now. A version command from someone else is taken over only when it is plainly a version query (`pacman -Q …`, `rpm -q …`, `dpkg-query -W …`, `brew list --versions …`, `<program> --version`); it runs with the user's rights in an empty folder.

**Safety and recovery** (SECURITY.md has the list): only inside a declared root; no link on the way may lead out of it; only plain text files are written (a link, folder, FIFO, socket or device at a target is refused); credentials (`~/.ssh` keys and `authorized_keys`, `~/.gnupg`, `.netrc`, cloud and registry credentials) never; files run at login (shell startup files, autostart, systemd user units, launch agents, environment.d, cron, Omarchy hooks) and executable files only when declared `--executable`, and the plan then says EXECUTABLE CONFIG. Two overlays (two copies) never change the same file: the second is refused with the name of the first. Before anything is written, a journal and a copy of every file are kept in ModJolt's state; a failure puts everything back at once, and a killed process is put back by the next `modjolt` command in that copy.

Verified on real apps (Debian 13 aarch64, Lima VM, bubblewrap; `examples/config-overlays/demo.sh`, a throwaway home folder): git 2.47.3 (`alias.st` through `[include]` in `~/.config/git/config`, `git st` runs), tmux 3.5a (`source-file` in the user's own `~/.tmux.conf`, their prefix kept), cargo 1.85.1 (`[alias] hi` merged into the user's own `~/.cargo/config.toml`, `cargo hi` runs). Each: stock, checks failing without the mod and passing with it (isolated, the real app reading the copy), preview writing nothing, a process killed after two of five files put back byte for byte by the next command, install, the user's later edits kept by undo, a conflicting edit refused with the difference, undo back to the files as they were. The same suite runs on macOS (`test/overlay-apps.test.mjs`).

### Omarchy

| Where | Arch | Omarchy, Hyprland | bubblewrap | Status | Notes |
|---|---|---|---|---|---|
| Try Omarchy aarch64 `edge` image in QEMU (Hypervisor.framework), one virtual display plus `hyprctl output create headless` | aarch64, kernel 7.3.6 | omarchy-dev 4.0.0.r8675.gf72858e, Hyprland 0.57.2 | 0.13.1 (installed in that image as a dependency of glycin and webkit2gtk) | verified (VM) | create, checks (isolated), install into `~/.config`, undo, recovery after a killed install, export, import into a fresh VM state; the installed overlay then exercised in the VM's real Hyprland session (two outputs, keys dispatched through `hyprctl`). Update: see the example's README |
| The same VM, re-run with the general overlay engine (2026-12-13), in a throwaway home under `/tmp` (the lab user's real `~/.config` unchanged, checked by hash) | aarch64 | omarchy-dev 4.0.0.r8675.gf72858e, Hyprland 0.57.2 | 0.13.1 | verified (VM) | stock Omarchy `config/hypr` plus a line of the user's own at the end of `hyprland.lua`; the example as the user's own mod: both proofs fail on stock and pass with it, both guards pass (isolated); preview writes nothing; killed between the two files and put back byte for byte by `modjolt status`; installed (the three lines appended after the user's own last line), `Hyprland --verify-config` on the installed home: `config ok`; undo keeps a line the user added after the install; a different installed version is refused |
| Without bubblewrap | | | missing | fails closed | `modjolt check` refuses with the reason (`modjolt doctor`); a user installs it with `sudo pacman -S bubblewrap` |
| x86_64, the stable channel, real monitors and docks, GPUs (Intel, AMD, Nvidia) | | | | not verified | needs real hardware or users |

The checks cannot start a private Hyprland inside the sandbox: Hyprland 0.57's backend library (aquamarine 0.16) will not start with only its headless backend (no device to allocate buffers from), its nested (Wayland) backend needs a host compositor offering `wl_compositor` 6 and `xdg_wm_base` 6 (sway 1.12 and weston 15 offer 5), and a virtual KMS device (`vkms`, which needs root to load) is taken over by the user's running session as a second GPU. So the example's checks run Omarchy's real Lua configuration, at the pinned commit, under a stand-in for Hyprland's Lua API that models monitors and workspaces, and Hyprland's own `--verify-config` for the configuration errors. They never reach the user's session (`/run` and the home folder are closed to them).

## Windows (native)

Not supported: no sandbox ModJolt can use (fails closed). WSL2 is not supported either (see above).
