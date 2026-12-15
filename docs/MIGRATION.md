# Moving from 0.3.0-rc.23 to 0.4.0-rc.1

0.4.0-rc.1 is a **cross-platform pre-release**: the first release for Linux as well as macOS, and it closes the rc.23 macOS screen-capture gap ([security advisory](advisories/MODJOLT-2026-001.md)). Install it as any upgrade (see [UPGRADING.md](UPGRADING.md)): your apps, mods, exports and approvals stay where they are.

**It is not a fully compatible replacement for rc.23 on macOS.** On a Mac, someone else's mods whose checks drive a browser (most web-app mods in the catalog) cannot be verified in this release; see below. Their verified environment is Linux. Each catalog entry lists where it installs and verifies.

## What you may notice

### macOS: browser checks of someone else's mods are refused (fails closed)

> **Since 0.4.0-rc.6** this no longer stops an import, an update or a save: the checks still do not run on macOS, and the mod is added after your approval, marked **NOT CHECKED ON THIS MAC**. The rest of this section describes 0.4.0-rc.1 to rc.5. See [UPGRADING.md](UPGRADING.md).

This is the change most likely to affect you.

- **Your own mods** (made in a copy where no one else's code ran) are not affected. Their checks still get the browser.
- **Someone else's mods** whose checks drive a browser: where someone else's code is or was in the project, `$CHROME` refuses on macOS and prints the reason: *"no browser for checks on macOS where someone else's code is or was in the project: Chrome's own sandbox cannot run inside ModJolt's sandbox on macOS …"*. `modjolt doctor` says the same.
- **Which mods.** Most web-app mods have such checks, including every mod in the published catalog except json-server `delay` (25 of 26 on 2026-12-13). On macOS, after your approval, the import runs the checks, they fail, and the import stops with: *"These checks need a browser, and on macOS ModJolt starts none where someone else's code is or was in this project … They cannot pass on this Mac, and nothing in the code or the checks is wrong because of it."* `modjolt abort` takes you back: the mod is not added. You cannot keep it as an unverified mod. Checks that need no browser (CLI, server, Go, Rust, Python, shell and config-overlay mods) verify as before.
- **On Linux** the same mods verify: the browser keeps Chromium's own sandbox there (see [PLATFORMS.md](PLATFORMS.md)).
- **A project that already holds someone else's mod** (imported under rc.23) gets no browser for its checks after the upgrade. `modjolt check`, `modjolt save`, `modjolt update` and `modjolt test` with a browser then fail on macOS. The app you already use (`modjolt use --link`) keeps working, because it is a finished copy. Removing the mod does not make the project trusted again: start a fresh copy (`modjolt get`) for your own mods.

Why: Chrome's own sandbox cannot run inside ModJolt's sandbox on macOS (macOS refuses a second sandbox in one process). Chrome started outside it would let a check reach your files through Chrome's debugging protocol (measured). rc.23 ran Chrome with its own sandbox off, under ModJolt's sandbox with the screen open. Details: [SECURITY.md](../SECURITY.md) ("Browsers").

### macOS: isolated steps no longer get the screen

Checks, builds, installs and the app's tests no longer reach WindowServer, Core Animation's render server or the screen-recording services. A check that took screenshots of the display itself fails now. A check that takes a screenshot of its own page through the browser keeps working for your own mods. This closes the rc.23 gap: with rc.23, code in those steps could capture the screen when your terminal or agent app had Screen Recording permission.

### Approvals

- **Mods you approved under rc.23 stay approved.** The isolation rules' version (`SANDBOX_POLICY` 4) and the approval hash are unchanged for every mod without a config overlay. Nothing is asked again.
- **Config overlays** now carry their settings in `mod.json` (`overlay`): roots, version command, pin, each file's strategy and executable flag. They are part of the approval hash, and the approval is bound to the file-by-file plan. An overlay plan that changes after approval (a root, strategy, executable flag, version command or pin) is refused until you approve it again. A pin you make after import changes the plan, so it asks again. No overlay mod from someone else was published before this release.
- **Build command of an imported mod:** applied with the approval (E33). Approvals recorded before this release show it but do not apply it. Set it yourself if the checks need it: `modjolt config build "<command>"`.
- **Remembered check results** are forgotten once after the upgrade, as after every upgrade; the next `check` or `save` runs them again.

### Set-up commands survive undo

`modjolt undo` and `rollback`, even back to the start, keep the install, build, test and run commands you set with `modjolt config`. Before, they went back to the guesses made when the copy was made. If you relied on undo to reset them, set them again with `modjolt config`.

### Python

- **`python-lock`** (new): Poetry, PDM, PEP 751 and hashed pip requirements files are installed by ModJolt reading the lock itself. Poetry, PDM and pip never run. Every package needs a SHA-256.
- **Python, Go and Rust apps with someone else's mod** are new (rc.23 refused every app that was not JavaScript). A `uv.lock` must carry a SHA-256 for every file (no trust on first use); git and outside-the-app sources are refused.
- An install command that runs pip, `poetry install` or `pdm install` directly is refused in a project someone else's code ran in.

### Other changes you may see

- **Build-output folders:** a build may write a `package.json` only inside a framework's output folder that git ignores (`.next`, `.nuxt`, `.output`, `dist`, `build`, …). Next.js and Nuxt now build isolated. A generator that writes a `package.json` elsewhere in the source tree (for example Paraglide's `src/lib/paraglide/messages/package.json`) is still refused, so the catalog's Hollama `edit-reply` is expected to stop at its isolated build (from reading the build; not run end to end).
- **`modjolt test`:** when no test could start (for example the browser refused a Playwright launch switch), it now says "no test ran" and blames no mod. Playwright suites do not run under `modjolt test` in this release.
- **macOS, pnpm 12:** an isolated install with pnpm 12 (what Corepack picks for an app that does not pin pnpm) is refused: pnpm 12 keeps an operation lock in `/tmp`, which isolated steps cannot write. Put pnpm 10 or 11 on `PATH` (`npm i -g pnpm@10`) and `modjolt config install "pnpm install --frozen-lockfile"`. Linux is not affected.
- **A refused write fails the step and says why**, and a step making no progress for 5 minutes is stopped (`MODJOLT_STALL_S`).

## On Linux (new)

See the install section of the [README](../README.md#before-you-start) and [PLATFORMS.md](PLATFORMS.md). In short:

- bubblewrap 0.8 or later, and unprivileged user namespaces. On Ubuntu 23.10 to 24.04 with the default AppArmor setting, someone else's mods are refused until you add the AppArmor profile for bubblewrap given in PLATFORMS.md. Your own mods still work.
- For browser checks, Chromium or Chrome from the distribution or vendor, not a snap.
- WSL2 and Windows are not supported.
- Run `modjolt doctor` after installing: it says whether this machine can isolate someone else's mods, and why not.

## Going back to rc.23 is not recommended

rc.23 has the macOS screen-capture gap described in the [security advisory](advisories/MODJOLT-2026-001.md). Do not go back to it to run someone else's browser-check mods on macOS; verify those on Linux, or wait for a release that restores them securely. rc.23 also predates the `overlay` settings in `mod.json` and ignores them. If an upgrade itself fails, UPGRADING.md describes how ModJolt's program folder is laid out; keep using 0.4.0-rc.1 once it installs.
