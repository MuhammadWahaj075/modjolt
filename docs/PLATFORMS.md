# Platforms and ecosystems

What ModJolt supports for **someone else's mod** (imported, not made on this machine), where every install, build, check and test runs isolated. Your own mods in an app nobody else's code has touched install as you do, without the two-step rule.

**verified**: run end to end on this platform with the real CLI (install in two isolated steps, build, checks, the app's own tests, undo or abort) and covered by `test/profiles.test.mjs`.
In these runs the person's approval of the imported mod was not given (only a person can). The isolated path was exercised with the project marked as having run someone else's code, which takes exactly the same install, build and check steps, and the copy in use was made from such a project without mods.

**builds only**: install, build and checks work; a later step is known not to.
**not supported**: refused (fails closed, nothing runs) or never tried.

## macOS (Apple silicon, `sandbox-exec`)

| Ecosystem | Needs | Status | Notes |
|---|---|---|---|
| npm, pnpm, Yarn | the app's lock file | verified | unchanged: download with install scripts off, then scripts with no network |
| Go | `go.mod` + `go.sum` | verified (gotify/server v3.2.0, cgo + SQLite) | download: `go mod download` with `GOFLAGS=-mod=readonly`, `GOTOOLCHAIN=local`, `GOWORK=off`, `GOENV=off`, default proxy, checksum database on. Offline: `go mod verify` with `GOPROXY=off`. Builds/checks/tests: `GOPROXY=off GOTOOLCHAIN=local GOFLAGS=-mod=readonly` |
| Rust | `Cargo.toml` + `Cargo.lock` | verified (sharkdp/fd v10.5.2) | download: `cargo fetch --locked` (downloads only; build scripts and proc macros run only when compiling). Offline: `cargo fetch --locked --offline`. Builds/checks/tests: `CARGO_NET_OFFLINE=true`, the default toolchain's own `cargo`/`rustc` (never the rustup proxy, so a `rust-toolchain` file cannot choose or download a toolchain) |
| Python with uv | `pyproject.toml` + `uv.lock`, `uv` installed | builds only (cookiecutter v2.7.1) | download: `uv sync --frozen --no-build --no-install-workspace` (wheels only, nothing built) plus the wheels of the `[build-system]` back end. Offline: `uv sync --frozen --offline` builds the project and any source-only package. `modjolt use --link` (the sealed copy you run) is refused: a virtual environment's `python` is a link to the interpreter outside the copy, which the seal does not accept |
| Python without `uv.lock` | `requirements.txt`, `setup.py`, unlocked `pyproject.toml` | not supported | nothing pins and hashes what would be fetched, and building a source package runs its code while downloading |
| No dependencies (shell scripts, config) | nothing | verified | no install step; checks still isolated |
| Anything else (Ruby, PHP, Java, .NET, `make deps`, …) | | not supported | fails closed with the list above |

Refused in every ecosystem: a mod that changes package-manager configuration (`.npmrc`, `.yarnrc*`, `.cargo/config(.toml)`, `rust-toolchain(.toml)`, `go.work`, `uv.toml`, `pip.conf`, `.python-version`, …), such files git does not track found in the app, and dependency sources other than the public registries added by a mod (Go `replace` to a folder; Cargo git, other registries, `[patch]`, paths leading out of the app; uv git, path, URL sources and index settings).

Python packages with no wheel for the chosen interpreter stop the download step (nothing is built there). Pick a Python they have wheels for: `modjolt config install "UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen --python 3.13"`.

Known, not specific to an ecosystem: `modjolt test` cannot write `$MODJOLT_BUILD`, so a test command that puts its output there (the guessed Rust one) fails; use a target folder in `$TMPDIR`.

## Intel Macs

Not tested. Nothing in the profiles is specific to Apple silicon.

## Linux (bubblewrap)

Not supported for someone else's mods: the isolation is written but untested, and the download step is not limited to https (see SECURITY.md). The profiles are the same code.

## Windows, WSL2

Not supported (see SECURITY.md).
