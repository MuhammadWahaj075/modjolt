# Your first mod, step by step

> **macOS and this release (0.4.0-rc.3):** on a Mac, ModJolt starts no browser for someone else's code, so by default mods whose checks drive a browser (Excalidraw's included) cannot be verified there: after your approval the import stops with the reason, and nothing of the mod is added. On Linux they work. **Opt-in on a Mac with Apple silicon:** install Lima yourself (`brew install lima`), then run `modjolt vm setup` once (downloads about 0.4 GB, takes about 3.5 minutes). Such imports are then verified in ModJolt's own Linux VM, each taking about 3 minutes more, and are labelled **VERIFIED (Linux VM on this Mac)**, never as verified on macOS. This guide's request is the pyenv mod, which has no browser checks and finishes on a Mac after you approve it, with or without the VM. See [MIGRATION.md](MIGRATION.md) and [PLATFORMS.md](PLATFORMS.md).

This guide assumes you have never used git or ModJolt. You talk to Claude Code in plain words; it does the technical work, and it stops before anything from someone else runs, so that you can approve it yourself.

## What you need

- A Mac with Apple silicon (M1 or later). This release was tested on macOS 27 with Claude Code 2.1 and Node.js 22; other systems and agents are not part of this preview.
- **Claude Code**, installed and signed in. Check: open the Terminal app, type `claude` and press Return. If you see Claude Code's welcome screen, you are ready; type `/exit` to leave. Claude Code may have its own subscription or usage costs; ModJolt itself has none and needs no ModJolt account or API key.
- **Node.js 20, 22 or 24.** Check: in Terminal, `node --version`. If it is missing or older, install the LTS version from https://nodejs.org. Node 25 and newer are not supported in this preview: they no longer include Corepack, which some web apps (Excalidraw, for one) need. This guide's pyenv request does not need Corepack.
- **git.** Check: `git --version`. If macOS offers to install the "command line developer tools", accept.
- A few hundred MB free and a network connection for this request. A large web app is a different size: one Excalidraw journey used about 8.5 GB. On a Mac it finishes only in the opt-in Linux VM (`modjolt vm setup`), and that result is not native macOS. Chrome is only for those browser checks.
- **Only for the CLI-only install: the GitHub command-line tool, signed in to any free GitHub account**, to verify that the release came from `github.com/modjolt/modjolt` (GitHub only checks attestations for signed-in users, even on public repositories). In Terminal: `brew install gh` (or see https://cli.github.com), then `gh auth login` and follow the prompts. No access to ModJolt's repositories is needed.

Plan on about a minute of machine time for this pyenv request, plus the time you spend reading the change. Measured on 2026-12-13 from a clean home on an Apple silicon Mac, internal disk: under half a minute to the approval prompt, then about 40 seconds of checks after you approve. An Excalidraw request is longer. On a Mac it verifies only after `modjolt vm setup`, and the result is labelled VERIFIED (Linux VM on this Mac), not native macOS. Without that VM it stops after your approval.

**Use a test setup for your first tries.** The customised app runs with your own rights, like any program you install. Best: a separate standard macOS user (System Settings → Users & Groups). At least: a browser profile you don't use for anything else, and only throwaway drawings. Web apps you run on your own computer at the same address (for example `localhost:3000`) share that browser's stored data. Undo puts the app's code back; it does not undo what the app saved.

## 1. Start Claude Code in a new folder

In Terminal:

```bash
mkdir -p ~/modjolt-trial && cd ~/modjolt-trial && claude
```

Then install ModJolt as a Claude Code plugin (recommended; once per machine). Type in Claude Code:

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

The plugin brings ModJolt's skill and its `modjolt` command; nothing else to set up. If Node.js is missing or too old, Claude says so and what to install. (`modjolt/plugin` also works; it is the older name.)

## 2. Paste the request

Paste the request from the page of the mod you want (each mod's page has its own), or the one in the [README](../README.md#try-a-mod), and press Return. Claude Code asks your permission before it runs commands; read what it wants to run and allow it.

It will (with the plugin installed, it skips steps 1 and 2):

1. download ModJolt from its official GitHub release, check GitHub's attestations for the release and the file, and check the file's SHA-256 against the value in the request (stop if any of them fails),
2. install it for your user only (no password, nothing outside your home folder),
3. download the app version the mod names into a new folder (normally `~/modjolt/<app>`; it never reuses a folder that has other things in it). This pyenv request has no install or build step,
4. fetch the mod and **show you what it changes**, then stop. (A mod that builds on another one fetches that one too. This pyenv mod does not.)

## 3. Approve it yourself, in your own Terminal window

The mods are someone else's code. Nothing of them runs until **you** approve them. ModJolt refuses approvals it can tell come from an agent, and Claude Code is told never to try; an agent allowed to run any command as you could still work around that, so keep its permission prompts on and approve only in your own window. Claude Code shows you a command like:

```bash
cd ~/modjolt/pyenv && ~/.local/bin/modjolt approve pyproject
```

(With the plugin, the command starts with the full path of the plugin's `modjolt`, because your own Terminal does not have it on its PATH. Paste it exactly as shown.)

Open a **new** Terminal window (Terminal menu: Shell → New Window), paste that command there and press Return. It lists every file the mods change, every line they add and every command their checks run. Read it. If you are happy, type exactly what it asks you to type and press Return. If not, type anything else: nothing will have run.

## 4. Tell Claude Code you approved it

Go back to the Claude Code window and say "I approved it, please continue". It runs the mod's checks in the macOS sandbox (your home folder, other projects and the network closed; changes only inside the app copy) and makes the customised copy the one you run. This pyenv request does not open a browser. In a project that has a `pyproject.toml` and no `.python-version`, `PYENV_PYPROJECT=1 pyenv version` shows the Python it picked. A web-app mod, on a system where its checks are allowed, opens at the address its start command prints.

## 5. Next time

Claude Code gives the customised app its own command (for this request: `pyenv`). If Terminal says the command is not found, add ModJolt's folder to your PATH once:

```bash
grep -qs 'HOME/.local/bin' ~/.zshrc || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
```

(adds the line only if it isn't there; for bash use `~/.bash_profile` instead of `~/.zshrc`), then open a new Terminal window. To stop the app, press Control-C in the window where it runs.

## Make your own

In any app folder ModJolt made, ask Claude Code for what you want, in your own words: "Add a keyboard shortcut that toggles the dot grid", "Make the default font bigger". ModJolt keeps it as your own mod, with a check that proves it works.

To share it: "Share my mod with the community." Claude Code prepares the exact plan (a repository under your own GitHub account, its files and topics) and asks you to approve it in your own terminal with one command, which shows you every file that would be sent. It publishes only after that yes. You get a link pinned to that version. This needs the GitHub CLI, signed in (`gh auth login`).

## Change your mind

Ask Claude Code, in plain words:

- "Remove that mod" or "undo the last change": the app's code goes back; data the app stored stays.
- "Update pyenv to the newest version and keep my mods": it checks the mods again and keeps your working version if they cannot be verified.
- "Uninstall ModJolt": removes ModJolt, its Claude Code skill and the notes it wrote into your app folders, and lists what it keeps: your app copies in `~/modjolt`, and the app's own command (for example `pyenv`) with the exact command to remove it.

## If you get stuck

Note where it stopped and what it said, in your own words. Do not send passwords, tokens or private files. A short description of the step and the message is enough.

## Install only

In Claude Code, the plugin is all you need: `/plugin install modjolt --marketplace modjolt/modjolt`, then ask Claude.

**CLI only / other agents (advanced):** to install the `modjolt` command for your own terminal or for other agents, from the release with its `install.sh`, paste this into Claude Code:

```text
Install ModJolt from its official release https://github.com/modjolt/modjolt/releases/tag/v0.4.0-rc.3 and, before installing, verify the release and the downloaded file with gh (gh release verify v0.4.0-rc.3 -R modjolt/modjolt, then gh release verify-asset v0.4.0-rc.3 <the file> -R modjolt/modjolt) and check the file against the release's published SHA-256 file. Stop if any check fails. Don't change my shell profile; tell me if a PATH change is needed.
```

If anyone gives you a ModJolt link from somewhere else, check that it really is `github.com/modjolt/modjolt` before you use it. An attestation shows the file came from that release; it doesn't make the code safe.
