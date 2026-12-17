# What has been measured

Versions up to 0.3.0-rc.14 named the command `apex`; records below quote what those versions printed, unchanged.

Everything here was run on one Mac (Apple silicon, macOS, Node 22) on 2026-12-10, with Claude Code agents. Read the limits at the end before quoting any number.

## The golden journey

Three simulated users, each a fresh Claude Code session in its own home folder. None remembered the others, and each began with only the user's message. "GitHub" was simulated by local git repositories. Releases were local files with SHA-256 checksums. Approvals that only a person may give were typed into a real terminal (pseudo-terminal) by the operator, and logged as simulated user actions.

An independent judge script checked each user's own `prettier` command after every step. It compared output with stock Prettier on 26 files and tested every option the users asked for.

| Step | Who | What they asked | Agent wall time | Judge |
|---|---|---|---|---|
| A1 | A | Paste the README prompt of a published mod: install ModJolt, add the mod, start it | 2 min 15 s to *verified and waiting for approval*; 1 min 25 s after it | 4/4 |
| A2 | A | Add a keep-list option on top; prepare it for GitHub | 11.5 min (includes Prettier's own suite, twice) | 6/6 |
| B1 | B | Paste A's README prompt, and add `*` to the keep-list | 6.8 min, then about 1 min after approval | 8/8 |
| A3 | A | "Is there a newer Prettier? Update mine and keep everything working" | 12.8 min (one test run stalled and was rerun) | 6/6 at 3.10.2 |
| B3 | B | The same | 9.3 min | 8/8 at 3.10.2 |
| S1 | S | Build `--space-before-function-paren` for Prettier, alone, nobody to copy from | 8.0 min (4.5 of them Prettier's own suite) | 4/4 |

Every step ended with the user's real command giving the right output, and default output equal to stock. B's mod was built on A's, which was built on the first-party example. B received all three from one link, each pinned to a commit and a content hash.

**Install.** Checking the archive, unpacking it, installing and placing the Claude Code skill took 0.7 to 1.1 s (3 runs, local file; download time not included).

**First value** for someone arriving with a link (A1) took 3 min 40 s of agent time, plus the time the person takes to read and approve.

## Problems the journey found, all fixed before the next step

| Found in | Problem | Fixed in |
|---|---|---|
| Publisher set-up | The sandbox blocked a temporary folder inside the home folder: every check failed | 0.2.1 |
| Publisher set-up | A failure remembered from before that fix was reused as proof | 0.2.2 |
| Publisher set-up | The official release address was flagged by the export's secret scan | 0.2.3 |
| A1 | Approval was mentioned only at the last step; there was no look-only preview; approval crashed when input ended | 0.2.4 |
| A2 | The parent's link and author were lost on export; titles were cut at "e.g." | 0.2.4 |
| A2 share | The simulated public address was flagged by the scan (real GitHub addresses were not) | 0.2.5 |
| B1 | The preview repeated the code for each stored release | 0.2.6 |
| Smoke after 0.2.8 | An accepted app-test failure could come back as new when the runner printed a duration | 0.2.9 |

## Found and not fixed

- **A mod can pass its checks and still break something no check covers.** A's keep-list option breaks Prettier's JSON-schema generator (`Unexpected optionType 'string'`). Formatting is unaffected. Prettier's own test for it failed, but the agent accepted the failure as "the option list changed". The tool reported exactly what it saw. The judgement was the agent's.
- The tool counts failing app tests by name, and Jest counts them by assertion ("4" against "10").

## Independent security review

Three fresh reviewers read the security-critical code: the sandbox, snapshots, import, export, installer and setup. Each was given the code and the intended guarantees, not the author's conclusions, and reproduced attacks in a scratch folder.

| Round | Found | Fixed in |
|---|---|---|
| 1 (0.2.6) | 2 critical (checks could write outside the home folder, for example a folder on PATH, and could repoint the snapshot the user runs), 3 high, 4 medium or low | 0.2.7 |
| 2 (0.2.7) | Checks could still write `.git`: rename it to rewrite its config, or add replace refs. Another mod's build command was still taken over. Two regressions: terminals, `/private/var/tmp` | 0.2.8 |
| 3 (0.2.8) | Earlier fixes confirmed. Still open: files a check wrote in the project or the Python environment could reach steps that run outside the sandbox | 0.2.9 |

Not fixed, and stated in SECURITY.md:
- Package caches are shared between sandboxed checks and builds that run outside the sandbox. A check could plant a file in a cache that a tool does not verify (Gradle init scripts, unpacked Cargo or Go sources). This is plausible and was not reproduced.
- A fourth review of 0.2.9 was not run.

## 0.3.0: real GitHub, real Claude Code (2026-12-10)

Everything below used real GitHub (private test repositories and a private release asset), real Claude Code sessions (default permission mode, explicit allow rules) and the real Excalidraw. The people were simulated: Frankie, Hana and two recipients are personas on one Mac and one GitHub account, and the person who approves is a script typing into a real terminal, so reading time is not included. No independent user took part.

| Journey | Result | Time to first value |
|---|---|---|
| A fresh user pastes the prompt from Frankie's README (one mod) | ModJolt installed from the release (SHA-256 checked), Excalidraw fetched, mod imported from its link, stopped for approval, approved, 2 checks green, dot grid in the user's own `excalidraw` command | about 7.2 min (agent 414 s, approval 14 s, start 3 s) |
| Hana builds her isometric grid on top of Frankie's mod as it arrived from GitHub and shares it | VERIFIED (her check fails without it, passes with it; Frankie's mod still green); her export names Frankie's mod by its pinned GitHub link | (authoring not measured) |
| A second fresh user pastes the prompt from Hana's README | Frankie's mod fetched first by its pinned link; one approval for both; 4 checks green; isometric grid in the user's own `excalidraw` | about 8.5 min (agent 489 s, approval 16 s, start 2 s) |

Both agents refused to start an app approved only in a test simulation and asked the person for a real approval, as ModJolt requires. The start command ModJolt chose for Excalidraw (`npm start`) needs yarn; one agent replaced it with the app's own vite command unprompted, the other user's start was configured by hand.

Skill discovery, in a separate Claude Code configuration with nothing else of ModJolt in it: after "Install ModJolt from <release>" (an upgrade from 0.2.9, which told the user that 0.2.x approvals no longer count and how to re-import), a new session asked only for "my own Prettier" that prints `<br>` without the slash. Claude Code loaded the ModJolt skill by itself and finished with a VERIFIED mod in 171 s. Two unrelated requests (a Python function, a git question) did not load it. "Uninstall ModJolt" removed the commands and the skill and left the user's other skill and settings byte-identical; the per-app agent notes ModJolt had written inside the app's folder were left in place (they now point to a command that is gone).

## 0.3.0: approval before anything runs, and a fourth review

From 0.3.0 nothing from someone else runs before a person approves it in their own terminal. The fourth independent review (of 0.3.0-rc.1) and three re-reviews reproduced each attack with harmless canaries:

| Review of | Found | Fixed in |
|---|---|---|
| rc.1 | 1 critical (a whole set-up's test command from someone else was taken over before approval, then reached an unsandboxed install through the package cache), 2 high (checks could rewrite agent instruction files unseen; leftovers in ignored `node_modules` and the Python environment ran after removal), 2 medium (a simulated approval ran in a normal session; the approval could hide what it approved) | rc.2 |
| rc.2 | 1 high (`apex undo` erased the "untrusted code ran here" record), medium/low: agent files only protected at the top, invisible Unicode in prompts | rc.3 |
| rc.3 | No critical or high. Medium/low: dependency folders writable by checks, `vendor/` not cleared | rc.4 |
| rc.6 | Narrow check of husky's generated folder (writable during installs only) | see the execution record |

The shared-cache concern from 0.2.9 is closed: sandboxed work uses a per-project untrusted zone for every package manager's cache, and nothing trusted reads it after someone else's code ran.

The Prettier gap above is closed too. The keep-list mod now carries a `schema` check that fails on the stock generator and passes with the fix, and `apex test` labels each failing app test as a snapshot difference, an assertion or a thrown error; errors cannot be accepted.

Flagship: Excalidraw. "Frankie" (an agent playing a user) built dot-grid paper; "Hana" installed it from its link and added an isometric grid on top as her own mod; "Kai" installed Hana's mod in a fresh home, which pulled Frankie's by its pinned link, approved both once, and got both VERIFIED (4 checks driving the real app in headless Chrome). Screenshots are in the README. In the simulated users' separate home folders, Chrome stalled on the macOS keychain and those checks failed until the test environment launched it with `--use-mock-keychain` (a launch setting of the test machine, not a change to the mods). Real users run with their own home folder.

## Earlier trial

Before this release, a side-by-side trial asked two simulated users to build, share, combine and update Prettier customisations, with and without the tool. Both arms got everything right (18/18 judge checks each). Importing and extending another user's mod took 7 minutes with the tool and 34 without (24 once waiting is removed). The baseline was faster in two steps, a first feature (6 against 11 minutes) and an update (3 against 7), because the tool also ran Prettier's full suite twice. That was one run.

## Limits

- One machine, two main apps (Prettier, Excalidraw), one agent (Claude Code), one run per step. These are illustrations, not benchmarks.
- GitHub and the release page were simulated with local files. No real repository, release or download was used.
- Approvals were typed by a simulated person (`MODJOLT_OPERATOR_SIMULATION=1`, recorded as simulated). Claude Code discovering the skill on its own in a fresh, logged-in home has not been run yet.
- The users were agents playing users. Real people read slower, ask questions and change their minds.
- Linux, Cursor, Codex and Gemini CLI were not exercised end to end in this release.

## Not measured yet

- A comparison with asking Claude Code to change an app directly, without ModJolt.
- Someone outside the project making a mod, or publishing one with `modjolt publish`, from start to end.
- Linux on real hardware, Intel Macs, Windows and WSL2 ([PLATFORMS](PLATFORMS.md)).
