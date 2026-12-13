# Changelog

## Unreleased (cross-platform release candidate: branches xplat-profiles, xplat-overlays, xplat-python, linux-lab findings)

Test suites on the merged head: see `docs/PLATFORMS.md` (support matrix). Not released.

### Security

- **Changed (security), macOS: no screen for isolated steps.** A check could capture the display (`CGDisplayCreateImage`) when the app that started ModJolt may record the screen. WindowServer, Core Animation's render server and the screen-recording services are now closed to checks, builds, installs and tests; the browser for checks keeps WindowServer (Chrome does not start without it), documented.
- **Documented, macOS:** the boundary of the browser for checks, measured (`test/browser-macos.test.mjs`): Chrome's own sandbox is off (it cannot start inside the profile); every Chrome process is under ModJolt's profile; a page cannot read the home folder, reach another machine or look up a name; keychain, pasteboard and Apple events are refused; LaunchServices and WindowServer stay open to the browser alone; the browser ends with its check, also when the check is killed. The profile's "localhost" is every address of this Mac (documented in SECURITY.md).
- **Changed (security), Linux: the browser for checks keeps Chromium's own sandbox.** Before, a check started Chromium inside its own sandbox with `--no-sandbox`. Now, as on macOS, the check's `$CHROME` asks a broker over a socket only that check sees: a host process beside the check (`src/bwrap-host.mjs`) starts Chromium (the program itself, never a launcher script or snap) in a bubblewrap sandbox of its own with the check's reads, writes and masks (home folder, other drives, `/run`, D-Bus, X11 and Wayland sockets, WSL drives, ModJolt's state closed; `--password-store=basic`; the profile in the check's zone), which may make the user namespaces Chromium's sandbox needs. Check and browser share one network namespace with only a loopback. Requests go through the same allow-list code as on macOS. Each launch is verified: renderers must be in user, PID and network namespaces of their own under seccomp-bpf, or the browser is stopped. Every browser ends with its check. Where Chromium's sandbox cannot run (Ubuntu 24.04's AppArmor default), browser checks fail closed with the reason in `modjolt doctor`, which now starts the browser and reports its sandbox. There is no `--no-sandbox` path left. Checks with network access get no browser on Linux. Tests: `test/linux.test.mjs`.
- **Changed (security), every platform:** a check's `--no-sandbox`, `--disable-setuid-sandbox`, `--no-zygote` and `--allow-file-access-from-files` are never passed to the browser. They are dropped with a note, not refused, because published checks and QUnit's Puppeteer runner pass them. `--remote-debugging-pipe` is refused. How the browser is sandboxed is ModJolt's decision. On Linux, Chromium's own sandbox is always on. On macOS, Chrome's own sandbox cannot start inside the seatbelt profile ModJolt runs it under (one profile per process; it stops with a trap). So ModJolt starts it without it, as every check already did, and that profile stays the browser's boundary.
- **Changed (security), Linux:** the Rust build-script exemption is narrowed. Inside `target/…/build/<crate>/out/`, only a `.github/workflows` folder may be written (jemalloc's, which fd's build copies). Agent instructions (Copilot's included), `.git`, package-manager configuration and dependency files stay protected there, inside `.github` too. fd v10.5.2 still builds on Debian 13. Build output never enters a mod: an export or import holding a file under `target/` or any build script's output folder is refused.

### Linux (bubblewrap)

- **Linux (bubblewrap), made safe and tested in virtual machines** (Debian 13 aarch64: every ecosystem end to end; Ubuntu 24.04: fails closed by default). It was written but had never run; its first run (rc.23 on Debian 13) found real gaps, all fixed:
  - A check could write under the home folder and other closed folders (into a throwaway folder that hid the failure): every closed folder is now read-only, as on macOS.
  - Agent instructions, package-manager configuration and dependency files that did not exist yet (an `AGENTS.md`, a `sub/.npmrc`) could be made, and none at any depth was protected: existing ones are now mounted read-only, and a new one is renamed `*.modjolt-blocked-*` when the step ends and the step fails (bubblewrap cannot refuse a name that does not exist yet).
  - Checks could reach every socket in `/run` (the container engine's, ssh's, and systemd-resolved's, which answers name lookups without network) and read ModJolt's approvals and other apps in the apps folder: all of `/run` is closed, and only the app, its zone and its toolchains are opened again.
  - Mounts that hold people's files anywhere (9p, drvfs, virtiofs, network shares, FUSE, removable drives, from `/proc/self/mountinfo`) are closed; WSL: also `/run/WSL`, and no `WSL*` variable reaches a step (WSL2 itself is not supported: never run on Windows).
  - Steps can no longer make user namespaces of their own (bubblewrap 0.8 or later); every process a step starts ends with it.
  - A protected file that is a link was mounted by following it (a link to a file outside the project would have opened it): links are never mounted.
  - With the distribution's Rust installed, `/usr/bin` was put first on every step's `PATH`, so an older Go there was used instead of the user's.
- **New:** the Linux sandbox is probed with the flags every step uses and a canary inside (ModJolt's state unreadable, no write outside the app reaching the disk, no network, no D-Bus, session or name-lookup socket, on WSL no Windows program). The reason there is no sandbox (bubblewrap missing or setuid, `kernel.apparmor_restrict_unprivileged_userns`, `kernel.unprivileged_userns_clone`, `user.max_user_namespaces`, a container, a failed canary) is in every "no sandbox" message and in the new `modjolt doctor`.
- **New:** checks on Linux can drive a browser (the system's Chromium or Chrome, not a snap; started by ModJolt with Chromium's own sandbox on, see the first entries above). Before, Linux checks got no browser.
- **Changed:** when a step runs past its time limit on Linux, it is asked to stop first, and killed 5 seconds later.
- **Fixed, Linux:** with ModJolt run from a folder right inside the home folder (`~/modjolt`), its own code was hidden from isolated steps, so a check's `"$CHROME"` failed at once (`Cannot find module …/chrome-shim.mjs`) and browser checks failed. ModJolt's own code folder is now always readable (never the home folder itself). This was the deb failure of the browser test on unchanged code: it depended on where the test copy was unpacked.

### Config overlays

- **New (E36, release blocker fixed): a config overlay travels whole, and the person approves its file-by-file plan.** `modjolt export` writes the overlay's settings into `mod.json` (`overlay`): every root, the version command, its pattern and the pin for the commit it was verified on, every file's strategy (`include --into … --format …`, `merge` and its format, `replace`, `lines`) and `--executable` flag. `modjolt import` reads them strictly (unknown fields, a target that is not `~/…` or holds `..`, overlapping roots, files outside every root, a bad pattern refuse the mod) and they are part of the approval hash. `modjolt approve` shows, for someone else's overlay, the plan `modjolt use --overlay --preview` shows (each file in the user's own configuration, its strategy, the lines it changes there, EXECUTABLE CONFIG and files run at login), computed against the user's own files with the mod applied to a throwaway clone; the approval records the plan's hash. With the approval, a copy with no overlay settings of its own takes the mod's (its own are never replaced). `modjolt use --overlay` refuses, writing nothing, when the plan is not the approved one (a root, strategy, executable flag, version command or pin changed since) until the person approves it as it is now (`modjolt approve <mod>` shows it). Someone else's version command is taken over only when it is plainly a version query (a package manager's query of named packages, or `<program> --version`/`-V`/`version`) and then runs in an empty folder; anything else is shown and left to the person. Tests: `test/overlay-share.test.mjs` (round trip of a three-root overlay with include, append and executable autostart; approval text; four kinds of change after approval refused; a mod changed while waiting refused; malformed settings refused).
- **Config overlays are a general capability for any app's configuration** (before: Omarchy's template folder only). They are app configuration under the home folder, never an operating-system change. A copy can declare several roots, folders or single files (`modjolt config overlay git ~/.config/git`, `modjolt config overlay tmux.conf ~/.tmux.conf`); a copy of an app with no user-config template is any repository the mods add the configuration to. Each file is written with a strategy, chosen from the change or declared with the new `modjolt config overlay-file <path> <strategy>`: add (refused over the user's own file), replace (declared; theirs kept), append (lines added at the end, applied whatever else the user's file holds: Omarchy's `hyprland.lua` change is now one), include (a drop-in hooked in with the app's own include line: git, tmux, kitty, Hyprland, ssh, Lua, Alacritty), merge (keys of JSON, TOML or INI, only where nothing else in the file changes; YAML refused) and lines (the mod's patch). New `modjolt use --overlay --preview` shows every file and line and writes nothing; `use --overlay` shows them as it writes. `modjolt config version` takes `--match "<regex>"` to pick the version out of a command's output. Undo and update keep the user's later edits (three states compared; a block, key or line they changed is refused with the difference, nothing changed); folders an install made are removed on undo. Safety: links out of a root, special files, credentials (never), files run at login and executable files (only when declared `--executable`, and shown as EXECUTABLE CONFIG), running as root, and two copies' overlays on one file are refused. An interrupted install or undo is now put back by the next modjolt command, `modjolt status` included. Verified with git, tmux and cargo on Debian 13 (`examples/config-overlays/demo.sh`) and Omarchy in its VM. Tests: `test/overlay-apps.test.mjs`.
- **New: config overlays**, for apps the user configures rather than builds (first: Omarchy). The copy is the app's source at the commit of the installed version; a mod changes the app's user-config template (`modjolt config overlay config ~/.config`). `modjolt use --overlay` writes the mod's files into the user's own folder only when the installed version is the one the copy is pinned to (`modjolt config version "<command>"`, `--pin`), every check passes on this exact code, and someone else's mod was approved; a file the mod edits gets only the mod's lines, applied to the user's own file. Files are written under a journal, with a copy of each one as it was kept in ModJolt's state: a failure part way puts everything back at once, an interrupted run is put back by the next command, and `modjolt use --off` restores exactly the previous files (it refuses, changing nothing, if the user changed one since). `modjolt status` says when the installed app is no longer the version the overlay was verified on. A config overlay's checks run only isolated, also for the user's own mods (no sandbox: not run). Example: `examples/omarchy-global-workspaces`. See `docs/PLATFORMS.md`.

### Python

- **New: Python apps locked by Poetry, PDM, PEP 751 or hashed pip requirements** (branch xplat-python) can be installed with someone else's mod, in the same two isolated steps as a `uv.lock`: `modjolt config install "python-lock poetry.lock"` (also `pdm.lock`, `pylock.toml`, or `requirements.txt [more.txt …]`, with `--no-project` and `--python 3.13`; guessed for a new app). Poetry, PDM and pip never run: ModJolt reads the lock itself (`src/pylock.mjs`: a strict TOML and requirements reader), refuses anything but pinned PyPI files with SHA-256 hashes, writes hashed requirements where no isolated step can write, and drives uv: wheels downloaded and installed without building (`--no-build --require-hashes`), source-only packages fetched and hash-checked by ModJolt's script, build back ends as wheels; then, without network, the source packages and the app built. Refused, with the reason: unpinned or hash-less requirements, `-e`, URL, git and path requirements, other indexes (`--index-url` to another host, `--extra-index-url`, `--find-links`, Poetry or PDM sources), `--trusted-host`, constraints files. A hash no file on PyPI has stops the download. `modjolt use --link` seals these apps as uv ones (RECORD-checked `site-packages`, ModJolt's own `bin/` programs, the interpreter's hash). Verified end to end with jrnl v4.6 (Poetry) and aws-sam-cli v1.175.0 (hashed requirements); see docs/PLATFORMS.md. Your own app with nothing of anyone else's in it runs the same steps, not isolated.
- **Changed:** a Python install command that runs pip, `poetry install` or `pdm install`/`sync` directly is refused for a project someone else's code ran in, naming the locks that work (it said only `uv.lock`).
- **New:** Python (uv) apps can be the command in use (`modjolt use --link`) when someone else's code ran in the project. Before, the seal refused them (a virtual environment's `python` is a link out of the copy); the seal is unchanged. The copy now keeps no environment: ModJolt picks a system Python before anything isolated runs and records its real path, version and SHA-256; the isolated install builds for it with `--no-editable --link-mode=copy`; only `site-packages` is sealed, every file checked against its package's RECORD (a planted `.pth` or `sitecustomize.py` stops the seal); the programs in `bin/` are written by ModJolt, check the interpreter's hash every time and start it with `-I -S -B` (no `.pth` processed, no `sitecustomize`, no `PYTHON*` variables, nothing written into the copy). A changed interpreter makes `modjolt use --link` prepare the copy again. Verified end to end with cookiecutter v2.7.1 on macOS and Debian 13 (VM). Tests: `test/python.test.mjs`.
- **Changed:** a uv app whose `[build-system]` names no requirements no longer tries to install an empty build back end in the download step.

### Go, Rust and web builds

- **New:** someone else's mod can be installed in Go, Rust and Python (uv.lock) apps, in the same two isolated steps as npm, pnpm and Yarn (a download that runs nothing, then the rest without network), from one table of per-ecosystem profiles in `project.mjs`. Before, such an import failed closed at the install for every app that was not JavaScript. Everything outside a profile still fails closed; the message now names what is supported. See `docs/PLATFORMS.md`.
- **Fixed:** cgo builds (Go apps using SQLite, for example) failed in the macOS sandbox: the compiler driver's lookup cache lives in the per-user temporary folder, and its warning ended up in the path Go runs. It is now kept in the project's zone (`xcrun_db`).
- **Fixed:** Rust installed with rustup (`~/.cargo/bin`) could not run in the sandbox at all (`cargo: command not found`). Isolated runs now use the default toolchain's own programs, opened read-only.
- **Fixed:** the zone of an isolated Go install could not be removed (Go makes its module cache read-only); `-modcacherw`.
- **Fixed (E34): web frameworks build isolated as they are.** A build could write no `package.json` anywhere but `node_modules`, so `next build` (`.next/package.json`, `.next/standalone/package.json`), Nuxt and Nitro (`.output/server/package.json`) and others failed, and with an earlier `.next` left in place Next.js retried the refused delete for ever. Now a build (never a check, test or install) may write a file named exactly `package.json` inside a build-output folder: a folder named like a framework's output (`.next`, `.nuxt`, `.output`, `.svelte-kit`, `.vercel`, `.netlify`, `build`, `dist`, `out`, …) at the app or a package of it, or `$MODJOLT_BUILD`, that git ignores, holds no tracked file, is no link and that no workspace pattern of the app could name. Agent instructions, `.git`, package-manager configuration, lock files, hooks and CI folders stay protected there; macOS and Linux decide it with the same code. On macOS the guards now also apply inside `$MODJOLT_BUILD` (as on Linux), which also fixes E20 (a build copying `package.json` into `$MODJOLT_BUILD` in the copy in use). Export and import refuse build output of web frameworks. Verified: NextChat (`yarn build`, standalone) and the Nuxt 4 starter on macOS; a malicious `.next/package.json` changes nothing `npm ci` installs or runs. Tests: `test/outputs.test.mjs`.
- **Fixed: a step that is refused a write fails, and says why.** A build or check that retries the same refused write is stopped at once; one that makes no progress (no output, almost no processor time) for 5 minutes (`MODJOLT_STALL_S`) is stopped. The refused paths it reported are named with the rule and what to do, also in its log, and protected files an earlier build left in its output folders are named before the build (macOS's own record of refusals is not readable; bubblewrap keeps none).

### Fixes

- **Fixed (E38):** going back with `undo`/`rollback`, even to the state at `start`, put back the set-up commands guessed when the copy was made and dropped the user's own `modjolt config install|build|test|run` (seen with `uv --python` and `python-lock`). Set-up commands are now this machine's set-up, like the overlay settings and the command in use, and are kept. A kept install command that is not one of the isolated installs is still refused in a project someone else's code ran in (test: `undo does not forget that someone else's code ran`).
- **Fixed (E15):** `modjolt check` no longer reports a failed build as checks that "fail as expected", and a failed build no longer proves a check.
- **Fixed:** export no longer flags any file with "token" (or "auth", "session") in its name as sign-in code: names are read word by word (`design-tokens.css`, `tokenizer.ts`, `author.js` are not; `accessToken.ts`, `auth/`, `SignIn.tsx` are). The exported README's Dependencies field names what the mod adds (`fflate@^0.8.2`).
- **Fixed:** a command on `PATH` that is a link into a toolchain installed in the home folder (`npm i -g --prefix ~/.local yarn`) was not found by isolated steps; the link alone is now readable (macOS) or made again (Linux).
- **Fixed (E32):** `modjolt test` can run Puppeteer suites. The browser for checks accepts Puppeteer's launch switches; each one only changes scheduling, prompts, popups, PDF or colour output, or marks automation. `--disable-features`/`--enable-features` keep only Puppeteer's UI and caching features (`IsolateSandboxedIframes` and `NetworkServiceInProcess*` are dropped).
- **Fixed (E33):** an imported mod's build command is applied with the approval. Before, it was shown and the recipient's checks failed until `modjolt config build`. `modjolt approve` now shows it as the command this copy will build with; the approval record names that exact command. Import sets it where the copy has no build command or no mods yet. Approvals recorded before this change leave it shown only.
- **Fixed (E31):** `{copy}` in the user's own `modjolt config run` is expanded by `modjolt use --link`, as import already expanded it.
- **Fixed:** `modjolt export --tar` failed on an app's first export (its exports folder did not exist yet). An exported README no longer says the checks run in "the macOS sandbox" on every platform.
- **Fixed:** an export says when a mod changes the app's dependencies (it said `none`), reports `modjolt test` when it ran, and says install scripts run sandboxed without network.

### Tests

- Tests: the "whole set-up from someone else" test kept its canary inside the temporary folder, which the export screen rightly refuses as a path on this machine when `TMPDIR` is inside the home folder; the canary now lives outside the home folder (the screen is unchanged).
- Tests: `test/linux.test.mjs` (WSL detection, mount masking and arguments from fixtures on every platform; on Linux the macOS canaries' equivalent, run for real). Tests that assumed macOS or the machine's git defaults now hold on Linux with the same intent.
- Tests: the approval tests need `expect` at `/usr/bin/expect`; without it the suites stop at once and say so (before, about 19 tests failed with unrelated errors). `CONTRIBUTING.md` lists the prerequisites.

## 0.3.0-rc.23

- **Fixed:** for your own mods, `modjolt use --link` failed (`Abort trap: 6`, exit 1, and the log held only a native stack trace) when the app is kept under a home folder, which includes the default `~/modjolt/`, and its build prints anything. The sandboxed build wrote its output to the project's records, outside the one folder it may write. Every build now logs inside its own folder, and the text is copied out afterwards. Found while making the first catalog mod (Excalidraw arrowhead size).
- Known limitation, not blocking: the exported README always says the app's own tests were "not run by the author" (`share.mjs` reads `appTests`, which is never recorded), and it has no section for the request link or limits.
## 0.3.0 (release candidate, not published)

rc.22, apps kept in the home folder (found by measuring the first-time journey on an internal disk):
- Someone else's mod could not be installed or built in an app kept under a home folder. Build tools look for their files in every folder above the app: Yarn 1 reads `.yarnrc` on every command and `.npmrc` when it installs, and Excalidraw's build looks for `.env` files. In a home folder they found the user's own files (for example `~/.npmrc`, `~/.env.local`). Those stay closed, and a closed file that exists was refused (EPERM), which stopped the tool. Now, in every closed folder above the app, the entries that exist are not even seen to exist from inside the sandbox, so tools that look first pass them by. Missing names stay simply missing. A plain Yarn settings file (no credentials) is readable, because Yarn 1 reads it without looking first. Found by measuring the first-time journey on an internal disk; earlier runs kept the app on an external drive, with nothing above it.
- An app kept directly in the home folder (for example `~/myapp`, set up with `modjolt init`) is now readable to its own checks. It was closed by the rule that keeps broad folders such as `~/Library` closed, so every check there failed at start-up.

rc.21, the user's own yes before publishing:
- `modjolt publish <mod> --confirm <plan>` now refuses unless the user approved exactly that plan in their own terminal: `modjolt approve --publish <mod>` shows where it goes (account, repository, visibility), the mods it builds on and every file's content, and asks them to type `publish <owner>/<name>`. As with `approve`, it refuses when it can tell an agent is asking. This is a consent step, not a boundary against an agent with unrestricted shell access.
- The yes is bound to the plan's full digest (files, account login and id, name, visibility, description, topics, author, parents, licence answer). It starts one publication within 24 hours. An interrupted publication of the same plan continues with it; a finished one is not sent again; any change needs a new yes.
- When GitHub created the repository but the answer was lost, the rerun adopts it only if it is still empty, has the plan's visibility, and was created after the attempt; otherwise it refuses, as before.
- Token permissions are read for gh's active account (correct with several accounts, and after a GitHub account rename). A repository name of only dots is refused. Plan messages say "updates" rather than "continues" for a finished publication.

rc.20, safer publishing (from an independent review of rc.19's `publish`):
- A plan never goes into a repository of another visibility: if the repository ModJolt created for the mod is public (or private), a plan with the other visibility is refused, and before sending anything `--confirm` asks GitHub for the repository's visibility now and refuses on any difference. ModJolt never changes a repository's visibility.
- Publishing under a new name starts a new history: the earlier repository's commits never go to the new one.
- Every export for publishing starts from an empty folder, and the second commit must hold exactly the planned files (the README aside), so a file the mod no longer has is never published.
- Commits contain only the plan's identity (GitHub noreply address) and UTC dates: the user's git configuration (identity, line endings, templates) and identity variables (`GIT_AUTHOR_*`, `GIT_COMMITTER_*`, `EMAIL`) no longer reach them. In rc.19 such variables replaced the noreply address.
- SECURITY.md describes publishing, including its limit: the user's yes is asked for by the agent's instructions; the tool cannot tell who typed `--confirm`.
- The first-time guide and README give measured times and space: about an hour and about 10 GB for the Excalidraw example (40 to 55 minutes measured on an external SSD).
- The release is published so that GitHub attests it (`gh release verify`); rc.19 was published without an attestation.

rc.19, first use, sharing and discovery:
- **Share with the community** (`modjolt publish <mod>`): prepares the export, the repository name under the user's own GitHub account, visibility, topics and licence note as a plan, and sends nothing. After the user's yes, `--confirm <plan>` creates the repository, pushes the mod, adds its pinned link to the README, adds the topics and checks that someone without a login gets exactly this content. It refuses: without a GitHub login, with a token that cannot create repositories, into a repository it did not create, with a parent mod others cannot fetch, or when the mod changed after the yes. An interrupted publication continues where it stopped and never creates a second repository. Commits use the GitHub noreply address.
- Generated mod pages have **one request that works for a first-time visitor**: this exact mod, ModJolt only from the official release named by the tool that made the export (checked with `gh release verify` and `verify-asset`), approval before any third-party code runs. Without a link there is no request at all, never a placeholder. A link that is not pinned to a commit is named as such.
- A mod made on another release **never leads to advice to move the copy back to an older release** (which can miss security fixes): moving forward is suggested only when the mod's release is newer.
- The import review says when a mod was made on another release and that its checks must pass on this one.
- Search (`find`, and `get` by name): a rate limit, a refusal and being offline are each named and never read as "nothing exists"; both discovery topics are searched (public repositories only); results that are forks, not tagged as mods, not GitHub addresses, or call themselves official without being published by github.com/modjolt are flagged.
- A parent mod republished at a new commit with the same content: `import <new link> --replace` records the new address (approved and checked again like any replacement), so mods built on it name the new address when exported. Without `--replace`, nothing changes.
- Importing from git no longer fails now and then with an internal error (`ENOTEMPTY`) while removing the fetched history: git's background housekeeping is off for these throwaway fetches, and the removal retries briefly.
- The approval refusal says what ModJolt does: it refuses approvals it can tell come from an agent.
- Dependency download with someone else's code (Yarn 1): ten minutes per connection instead of 30 seconds, and one retry of a download stopped by a network error, in the same isolated step and zone. Install scripts still run only offline. Found on Excalidraw 0.18.1 on a slow external drive, where activation stopped on `ESOCKETTIMEDOUT`.

rc.18, official home (no change to the engine or its security):
- Official addresses: releases and the two demonstration mods now live under https://github.com/modjolt. Generated mod pages link to the official release page.
- README, first-time guide, security contact and generated mod pages describe the sandbox as it is since rc.17 (home folder closed, writes only inside the app copy, no network except the dependency download).
- Brand files in `docs/brand/`; issue and pull request templates; the release script writes to `./dist` by default.

Trust boundary:
- Nothing of someone else's mod runs before the user approves it: not its checks, not a dependency install or build of the app with it, not the app's own tests, not the app. `apex import` stops before anything runs; `--preview` shows the code and the check commands and runs nothing. Before, checks of a mod the screen did not flag ran in the sandbox at import, and approval was needed only for the program the user runs.
- An approval is bound to the code, the checks and their permissions, the check files, the intent, the pinned parents, the commands the mod suggests and the app. Any change asks again; the same content is not asked again in another project. Approvals recorded by earlier versions covered less and no longer count: `apex approve` (no name) asks once for everything waiting.
- `apex approve` refuses inside an AI agent's environment or when an agent started it, not only without a terminal. Several mods are approved with one answer.
- Isolated runs keep package caches and temporary files in a per-project untrusted zone and can no longer write the user's own caches (`~/.npm`, `~/.cargo`, `~/go`, `~/.gradle`, `~/Library/Caches`) or per-user temporary and cache folders. A zone someone else's code wrote is emptied before a trusted install uses it. This closes the cache-poisoning path documented in 0.2.9.
- A dependency install with someone else's mod in the app runs in the sandbox (network on, secrets off); with no sandbox, such a mod is not run at all.

From an independent review of 0.3.0-rc.1 (5 confirmed findings, all fixed in rc.2):
- A whole set-up's test command from someone else is shown, never taken over (it could run before any approval and lead to code running outside the sandbox).
- After someone else's code ran in a project and is no longer in it, the untrusted zone is emptied and ignored dependency and build folders are removed before any trusted install, build or use.
- Checks cannot write instructions AI agents read in the project (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.cursor/`, `.mcp.json`, …).
- A copy made on simulated approvals does not run outside the simulation.
- The approval shows every check command in full, the check files and every version of the code; terminal control codes in someone else's text are shown, not obeyed.
- From the re-review of rc.2: the "someone else's code ran here" record lives outside the project's history, so undo, abort or rollback cannot clear it; agent, editor and git-hook files are protected at any depth (not only at the top); invisible and direction-changing characters in someone else's text are shown as codes; symlinked dependency folders are removed too; a person's approval lifts a copy waiting on simulated ones.
- From acceptance of rc.4 and rc.5: apps whose `prepare` runs husky (Excalidraw uses husky 7) install again: isolated installs set `HUSKY=0` for husky 9 and find no repository, so husky 7 and 8 skip their hook set-up too (no hook folder is writable from an isolated run); `apex status` marks a simulated approval as such; a failed install while preparing the copy in use is a plain error.
- rc.16: a run command written with $MODJOLT_ROOT or $MODJOLT_BUILD now works in the app's own command (found by acceptance of rc.15, which was not released); hints name the MODJOLT_* variables.
- rc.17, secure by default:
  - Every isolated step reads with default deny: home folders, other drives and temporary folders are closed as a whole, and only the app, its isolated zone, the toolchains and ModJolt's own code are opened again. The environment is an allow-list.
  - With someone else's mod in the app, dependencies install in two isolated steps: first the download, with no scripts; then the install scripts, with no network.
  - Mods that bring a non-registry dependency source are refused. So are package-manager configuration, and dependency files changed in ways a screen cannot read. Checks and builds cannot write package.json or lock files.
  - A browser for checks is started by ModJolt in a sandbox of its own, with a switch and address allow-list, bounded time and a watchdog.
  - Once untrusted, never automatically trusted: the record that someone else's code ran for a project is kept in ModJolt's own state, outside every place isolated code can write, written before that code runs and never cleared (removal, rollback, update, restart). The project's installs and builds stay isolated. The record is also kept in the project's `.git`, so a moved folder stays untrusted; with no sandbox nothing of such a project runs. The copy in use now lives outside the project (`~/Library/Application Support/ModJolt/active/`), so nothing planted in or above the project is found from it. It is built in a throwaway folder there, with a zone of its own and no read access to the working copy, then sealed into a new folder from ModJolt's own commits plus fresh copies of the install and build output (absolute links, and links leading out of it, are refused). A process still running from an earlier step cannot change what the user runs. Replayed mods are committed from what git applied out of ModJolt's records, never from the working copy. A simulated review marks the copy SIMULATED. The user's own changes saved in such a working copy run only after the user approves exactly that content. This replaces the earlier clean-up that made a project trusted again after the mod was removed.
  - When an isolated step ends, its process group and every process seen descending from it are stopped (only those). A process deliberately detached and orphaned within milliseconds can outlive the step inside its sandbox; see SECURITY.md.
  - Approvals name their two scopes (isolated checks and builds; the app runs with your rights) and are bound to the security policy version. Older approvals ask again.
  - The test suite and every browser request are time-limited (a test hang on 2026-12-11 is documented in the release evidence).
- rc.15: ModJolt identity. The command is `modjolt`, the Claude Code skill `modjolt`, new app copies go to `~/modjolt`, documented variables are `MODJOLT_*`. An earlier installation's own `apex` command, `apex-mods` skill, app-folder notes and `~/apex` apps folder are recognised by ModJolt's marks and records and carried over; anything else of those names is never touched. On-disk format, approvals, pinned mods and their hashes are unchanged; checks receive both `MODJOLT_*` and `APEX_*` variables. Uninstall lists what it keeps, including app commands made by `use --link` and how to remove them. Shorter install request; README, first-time guide, security summary and mod pages reworded; mod pages no longer carry install instructions for ModJolt itself, only a link to the official page.
- rc.14: the copy-paste request asks for a new local copy of the app, so an agent no longer stops to ask whether to reuse an existing one.
- rc.13: a yarn project whose start script needs yarn is started through corepack when yarn is not installed (Excalidraw now starts with no manual setting); uninstall also removes the agent notes ModJolt wrote into app folders under ~/apex; a shared mod's README follows the launch layout (get this feature, compatibility and verification table, make it yours, update or remove, credits); README follows the launch copy; first-time guide docs/QUICKSTART.md.
- README opens with a 29-second recording of the real Excalidraw journey; evidence from real GitHub links and real Claude Code sessions added to docs/EVIDENCE.md (rc.12, documentation only).
- A mod installed before 0.3.0, or approved only in a simulation, is no longer approved as it sits on disk: `apex approve` points to `apex import '<its source>' --replace`, which fetches it again, shows it and asks for approval of exactly what arrived.
- rc.8 re-ran failing checks once; rc.9 removes that again: the failures it was meant for came from Chrome stalling on the macOS keychain in the simulated users' separate home folders, not from timing, and it doubled the time of every expected failure while a mod is written checks-first.
- From the re-review of rc.3: dependency folders are writable only during installs, not by checks; ignored `vendor/` and `site-packages/` are cleared too; `apex rollback` clears like `undo`.
- Also: pack entries must be plain mod names; checks cannot reach the container engine's socket; an install command starting `python3 -m` is no longer replaced.

Other:
- `apex test` tells a changed snapshot, an assertion and an error the code throws apart. An error is never accepted as intended, and an error accepted earlier no longer counts. Results remembered by older versions compare correctly (a failure on the untouched release could show up as new).
- A start command with `"$APEX_BUILD/…"` in quotes makes a working launcher; the launcher no longer doubles the snapshot path.
- `apex check add <mod> <name> <command>` is refused with the right form (the mod's name was taken as the check's).
- `apex check` and `apex save` say to approve when someone else's mod is waiting, instead of "fix the code".
- With `CLAUDE_CONFIG_DIR` set, the Claude Code skill is placed there.

## 0.2.9 (release candidate, not published)

From a third independent review:
- A check that changes the app's own files fails, and `apex save` refuses while those files are still as the check left them. Before, a check of an imported mod could write a file (a `postinstall` script, an `.npmrc`) that the next save committed into the user's own mod and the install then ran.
- Nothing in `.apex` is open to checks any more, including the Python environment the install command uses (a check could plant code there that ran outside the sandbox). Checks use `$TMPDIR` for scratch space.
- The tool's git calls switch off Git LFS filters.
- Linux: `/var/tmp` is writable in the sandbox, as on macOS.
- `apex test`: an accepted failure matches whether or not the test runner printed a duration (an accepted failure could come back as new).

## 0.2.8 (superseded)

From a second independent review, of the 0.2.7 fixes:
- Checks cannot write the repository (`.git`). Before, moving `.git` aside let a check rewrite its config (a file-system monitor runs a program on the next `git status`), and replace refs could change what the snapshot checks out. Every git call the tool makes also ignores replace refs and file-system monitors.
- The user's command is built inside its snapshot, never copied from the working copy's build.
- Someone else's build command is shown, never taken over; only first-party examples bring theirs.
- A launcher made before snapshots is upgraded after every command, including one that stopped halfway.
- Regressions from 0.2.7 fixed: checks can open terminals again (`/dev/ptmx`, used by pexpect and node-pty) and write `/private/var/tmp`. Sibling projects stay protected when the tool's home folder is inside a temporary folder.

## 0.2.7 (superseded)

From an independent review of the security-critical code (9 findings, all fixed):
- The sandbox denies writes by default: only the project, package caches and temporary folders are writable. Before, a check could write anywhere outside the home folder (for example a folder on PATH).
- Checks cannot change the tool's state in `.apex`: the snapshot the user's command runs, pending imports, remembered results. Only a build writes its output folder.
- The snapshot the user runs gets its own fresh dependency install; nothing is copied from the working copy's dependency folders.
- A whole set-up's start command is shown, never taken over (it would become the program the user runs). A build command is taken over only where a sandbox exists. `--preview` saves nothing.
- Exporting again into an earlier export replaces only the export's own files (a `.git` folder, a LICENSE and other files stay). A blocked export leaves the earlier one untouched.
- The archive check reads PAX extended headers as tar does, and the unpacked folder is checked again for links.
- A launcher made before snapshots is upgraded even while an approval is pending.
- `apex approve` refuses when a pending mod's files changed after they arrived.
- Installer: reinstalling the version in use keeps the real previous version and never deletes the folder in use. The Claude Code skill counts as the tool's own only with its mark, not by its name.
- Bundled examples imported by name are first-party.

## 0.2.6 (superseded)

- `apex import --preview` shows each version of a mod's code once (it repeated the copies kept for other releases). Found in session B1.
- Migration, rollback and uninstall guide: docs/UPGRADING.md.

## 0.2.5 (superseded)

- The address prefix that stands for a public host in acceptance runs (`MODJOLT_PUBLIC_PREFIX`) is not flagged by the export scan. Real GitHub addresses never were. Found when user A shared an extension of a simulated-GitHub mod.

## 0.2.4 (superseded)

From the golden journey's sessions A1 and A2:
- `apex import --preview`: see a mod, what it touches and its code, with nothing applied and nothing run.
- The approval needed before someone else's mod runs as your app is said at import and in `apex status`, not only at `apex use`.
- `apex approve` treats input that ends without an answer as a refusal (it crashed).
- Sharing an extension of a received mod carries the parent's public link and its original author; `export --all` no longer relabels other people's mods with the exporter's name; `export --title`; "e.g." no longer ends a generated title.

## 0.2.3 (superseded)

- The official release address (when set) is not flagged by the export scan.

## 0.2.2 (superseded before use)

- Remembered check results are forgotten when the tool's version changes. Found in the golden journey: a guard check's failure caused by the 0.2.0 sandbox bug was reused after the upgrade and shown as proof.

## 0.2.1 (superseded before use)

- Checks may write to the user's own temporary folder when it is inside the home folder (`TMPDIR=~/tmp`, common on Linux). Found in the golden journey: every check of the Prettier example failed with EPERM.

## 0.2.0 (built locally, superseded by 0.2.1 before any use)

- The program you use never runs code that is not finished: `apex use --link` runs an activated snapshot (its own checkout, dependencies and build), switched in one step after a command finishes. Checks, updates, repairs, crashes and stale locks cannot expose stock or unverified code; with no finished snapshot the command refuses instead of falling back.
- Someone else's mod becomes the program you run only after your own approval of that content.
- Sharing: exports carry a content hash, pinned parents, author, evidence and licence note, plus a GitHub-ready README with a copy-paste prompt. Secrets and local paths block an export.
- Importing: archives screened before unpacking; git sources pinned to a commit with hooks, filters and submodules off; parents must match their pin; a different mod with the same name is never overwritten (`--replace` for a newer version, with everything built on it checked again).
- Arriving with only a link: `apex import <link>` outside an app says which app and version it needs and the next step.
- `apex find`: optional public GitHub discovery by topic; never installs.
- Updates warn before a release that changes how the app stores data; abort reinstalls the restored version's dependencies; remembered results are tied to the runtime and install command.
- `apex discard` keeps the recorded install, build, test and run commands.
- User-level installer and uninstaller; reproducible release archive with SHA-256.
- Regression tests for the five problems found in the Prettier product trial.

## 0.1.0

Mods MVP: intent, proven checks and code; update, import, export, undo; app test comparison; `apex use`.
