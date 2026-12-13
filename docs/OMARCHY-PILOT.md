# ModJolt on Omarchy: experimental pilot guide


Thanks for trying ModJolt on Omarchy. This guide takes you from nothing installed to one working change in your own Hyprland configuration, and back out again. It should take 20 to 30 minutes.

**Please read this first.** Omarchy support is **EXPERIMENTAL**. We have tested it only in a virtual machine: Omarchy's aarch64 `edge` image, one virtual display, no real GPU. You would be the first person to run it on real hardware. Every step below shows you what it will change before it changes anything, and every change can be undone. Still, if a step's output doesn't match what this guide describes, stop there and send us what you saw (section 8).

What ModJolt does here: it keeps a copy of Omarchy's source at the version you have installed. A "mod" is one change to Omarchy's user-config template, plus checks that prove the change works. `modjolt use --overlay` writes the change into your own `~/.config`. It writes only files under your home folder, never as root, and never touches `/usr/share/omarchy`.

---

## 1. Prerequisites

### 1.1 What you have

```sh
uname -m                                   # x86_64 or aarch64
uname -r                                   # kernel
omarchy-version 2>/dev/null; pacman -Q omarchy hyprland
```

Please keep this output. You'll send it with your report. On `edge`, `pacman -Q omarchy` prints `omarchy-dev <x.y.z>.r<n>.g<short-commit>-<rel>`. On stable it should print `omarchy <x.y.z>-<rel>`, but we have **not** seen stable's output yet. If you see something else, send it to us before you go on.

### 1.2 Packages

Required:

```sh
sudo pacman -S --needed bubblewrap git nodejs lua
```

| Package | Why |
|---|---|
| `bubblewrap` | the sandbox. A config overlay's checks run **only** inside it. Without it, they refuse to run and nothing is written |
| `git` | ModJolt keeps Omarchy's source as a git copy |
| `nodejs` (20 or newer) | ModJolt is a Node.js program. A Node you already manage with mise works too |
| `lua` (5.5) | the Omarchy checks run Omarchy's real Lua configuration with it. Hyprland itself comes with Omarchy |

Only for the release check (step 2): `sudo pacman -S --needed github-cli`. Sign in once with `gh auth login`. Any free GitHub account works; GitHub checks attestations only for signed-in users.

**Not needed for this pilot:** `npm`, `uv`, `rust`/`rustup` and `chromium`. ModJolt needs those only for mods of other kinds of apps: JavaScript, Python and Rust apps, and checks that drive a browser. If you want them later: `sudo pacman -S --needed npm uv rustup chromium`.

### 1.3 Kernel and user namespaces

bubblewrap needs unprivileged user namespaces:

```sh
sysctl kernel.unprivileged_userns_clone user.max_user_namespaces 2>/dev/null
bwrap --unshare-all --ro-bind / / --dev /dev --proc /proc true && echo "bubblewrap works"
```

Good: `kernel.unprivileged_userns_clone = 1` (or the key is missing), `user.max_user_namespaces` above 0, and `bubblewrap works`. The `linux-hardened` kernel sets the clone value to 0. Running that kernel is fine, but ModJolt will refuse to run the checks and will say why. Please tell us if that's your setup.

---

## 2. Install ModJolt from the official release

Get it only from `https://github.com/modjolt/modjolt/releases/tag/v0.4.0-rc.2`. If someone sends you a ModJolt link from anywhere else, don't use it.

```sh
mkdir -p ~/Downloads/modjolt-release && cd ~/Downloads/modjolt-release
curl -fLO https://github.com/modjolt/modjolt/releases/download/v0.4.0-rc.2/modjolt-0.4.0-rc.2.tar.gz
curl -fLO https://github.com/modjolt/modjolt/releases/download/v0.4.0-rc.2/modjolt-0.4.0-rc.2.tar.gz.sha256

# 1. the file matches the SHA-256 published with the release
sha256sum -c modjolt-0.4.0-rc.2.tar.gz.sha256          # must print: modjolt-0.4.0-rc.2.tar.gz: OK
echo "09773da947a08d640c4d4aff7e0b2ada770cc4765cc15750557ea306b13207db  modjolt-0.4.0-rc.2.tar.gz" | sha256sum -c   # the value in this guide, same result

# 2. GitHub's attestations for the release and for this file
gh release verify v0.4.0-rc.2 -R modjolt/modjolt
gh release verify-asset v0.4.0-rc.2 modjolt-0.4.0-rc.2.tar.gz -R modjolt/modjolt

# 3. only if all of the above passed
tar -xzf modjolt-0.4.0-rc.2.tar.gz
./modjolt-0.4.0-rc.2/install.sh
```

**Stop if any check fails.** An attestation shows the file came from that release. It doesn't prove the code is safe.

The installer needs no `sudo` and doesn't edit your shell profile. The program goes to `~/.local/share/modjolt` and `~/.local/bin/modjolt`, and ModJolt keeps its own state (the undo journal of step 5) in `~/.local/state/modjolt`. It also teaches AI agents how to use ModJolt, whether or not you have them installed. On Omarchy that means:

- a section between `<!-- modjolt:start -->` and `<!-- modjolt:end -->` in `~/.agents/AGENTS.md`, Omarchy's shared agent instructions (Omarchy links that file as `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`). The rest of the file stays as it is;
- `~/.claude/skills/modjolt/SKILL.md` and `~/.gemini/GEMINI.md`.

The uninstaller (step 5) takes these out again. If it says `~/.local/bin` is not on your PATH, add that line to your shell profile yourself, then open a new terminal.

Expected first line: `✓ modjolt 0.4.0-rc.2 installed for <you> in /home/<you>/.local/share/modjolt`. On Node 25 or newer you'll also see a `!` line saying neither Corepack nor yarn was found. That doesn't matter for this pilot.

---

## 3. `modjolt doctor`

```sh
modjolt doctor; echo "exit $?"
```

Good output looks like this (versions will differ):

```
platform: linux x64 (or arm64), <kernel>, node <version>
bubblewrap: 0.13.1 at /usr/bin/bwrap
  kernel.unprivileged_userns_clone = 1
  user.max_user_namespaces = <number>
sandbox: bwrap, working (checked just now with the flags every step uses: ModJolt's state unreadable, no write outside the app, no network)
browser for checks: ...
exit 0
```

What matters is **`sandbox: bwrap, working`** and **exit 0**. The `browser for checks` line doesn't matter for this pilot. In our VM it found Omarchy's Google Chrome; it can also say `refused`.

Bad: `sandbox: none (...)` and exit 1. Your own non-overlay mods would still work, but Omarchy checks won't run and nothing will be written. Send us the whole output.

---

## 4. A first change: global workspaces 1-10 on every monitor

This is the change from Omarchy discussion [#17647](https://github.com/omacom/omarchy/discussions/17647). Since Omarchy gave each monitor its own block of workspaces, a second monitor uses 11-20, and apps change workspace numbers when a monitor comes or goes. This mod brings back global workspaces:

- Super+1 goes to workspace 1 from whichever monitor you are on;
- an app keeps its workspace number when a monitor is plugged in or unplugged;
- the bar shows 1-10 on every monitor.

It ships with ModJolt as an example, so it's first-party and needs no approval step. If this isn't the change you want, do steps 4.1 to 4.4 anyway: they write nothing. Then tell us what you want instead.

What it writes into your `~/.config/hypr`. Nothing else is touched:

- `global-workspaces.lua`, a **new** file;
- three lines **appended** at the end of your own `hyprland.lua` (an empty line, a comment, `require("hypr.global-workspaces")`). Everything else in that file stays as you have it.

It also deletes `~/.local/state/omarchy/monitors/workspaces`, the per-monitor block file the bar reads, each time Hyprland loads the config. Omarchy writes that file again once the mod is gone.

### 4.1 Your copy of Omarchy at your installed version

ModJolt needs the Omarchy source at exactly the version you have installed:

- **edge:** the commit is the hex after `.g` in `pacman -Q omarchy`. For example, `omarchy-dev 4.0.0.r8675.gf72858e-1` is commit `f72858e`. Open `https://github.com/omacom/omarchy/commit/<that short hash>` for the full 40-character hash.
- **stable:** the tag `v<x.y.z>` from `pacman -Q omarchy`. For example, `omarchy 4.6.1-1` is tag `v4.6.1`. *Not yet tested.*

The mod was verified on edge commit `f72858ea31f952104db565c87a60aa233339377a`.

**A. Your installed commit is f72858e.** This is the path we tested:

```sh
modjolt get omacom/omarchy f72858ea31f952104db565c87a60aa233339377a
cd ~/modjolt/omarchy
```

**B. Any other version.** Start from the verified commit, then let ModJolt carry the mod to your version and re-run its checks there:

```sh
modjolt get omacom/omarchy f72858ea31f952104db565c87a60aa233339377a
cd ~/modjolt/omarchy
# continue with 4.2 and 4.3, then:
modjolt update <your full commit or tag>
```

We tested path B twice, on edge only: from f72858e to b100d51 (329 commits) and, with this release, to 8329a59 (`omarchy-dev 4.6.0.r9018.g8329a59`, 343 commits). All four checks were green both times. We have not tested it on stable or on your version. If `modjolt update` reports a check that isn't green, your copy stays as it was. Stop there and send us the output.

### 4.2 Tell ModJolt this copy is configuration

```sh
modjolt config overlay config ~/.config
modjolt config version "pacman -Q omarchy hyprland"
modjolt config version --pin     # path A now; path B only after modjolt update
```

`--pin` records your installed versions of Omarchy and Hyprland. ModJolt will write into `~/.config` **only** while exactly that version is installed. After an Omarchy update, it refuses until the mod has been checked on the new version.

### 4.3 Add the mod (its checks run in the sandbox)

```sh
modjolt import omarchy-global-workspaces
```

Expected:

- `checks run isolated (bwrap: no network, no access to your secrets)`
- `proven for "global-workspaces": workspaces, bar-labels`
- `✓ import finished … 4 check(s) green`
- `overlay: not installed into ~/.config yet`

The checks load Omarchy's real Lua configuration in a private, throwaway home inside the sandbox. They can't see your real `~/.config` or your running session.

### 4.4 See exactly what would change (writes nothing)

```sh
modjolt use --overlay --preview
```

It lists both files, marked "the app runs code or commands from this file", and your installed version. Check that it names only `~/.config/hypr/global-workspaces.lua` (a new file) and `~/.config/hypr/hyprland.lua` (lines appended). **If it lists anything else, stop.**

Before you continue, take your own backup. It's optional but cheap:

```sh
cp -a ~/.config/hypr ~/hypr-backup-$(date +%F)
sha256sum ~/.config/hypr/hyprland.lua > ~/hypr-before.sha256
```

### 4.5 Install it

```sh
modjolt use --overlay
hyprctl reload
hyprctl configerrors          # should print nothing
modjolt status
```

The checks run again before anything is written. Expected: `✓ installed into ~/.config: ~/.config/hypr/global-workspaces.lua, ~/.config/hypr/hyprland.lua`, and `modjolt status` shows `global-workspaces VERIFIED` and `overlay: installed in …`.

**Try it**, ideally with a second monitor:

- Super+1 and Super+2 from each monitor;
- a window on workspace 2, then unplug and replug the monitor: is it still on 2?
- does the bar show 1-10 on every monitor?

---

## 5. Undo, and what is backed up

```sh
modjolt use --off
hyprctl reload
sha256sum -c ~/hypr-before.sha256     # hyprland.lua: OK, if you did not edit it meanwhile
ls ~/.config/hypr/global-workspaces.lua   # "No such file": it is gone
```

- **What ModJolt keeps.** Before writing anything, ModJolt saves a journal and a copy of every file it will touch in its own state, which no check can reach. `use --off` puts every file back exactly as it was. The file it added is removed, and the three lines are taken out of `hyprland.lua`. Lines you added yourself in the meantime stay.
- **If you edited `global-workspaces.lua` yourself**, undo refuses and changes nothing, so your edit isn't lost. It tells you which file and shows your edit. Move your version out of `~/.config/hypr`, then run `modjolt use --off` again straight away (until then `hyprland.lua` still asks for the file you moved), then `hyprctl reload`.
- **If an install was interrupted** (crash, power loss, killed terminal), the next `modjolt` command in that folder puts every file back first. `modjolt status` is enough.
- **Not backed up by ModJolt:** `~/.local/state/omarchy/monitors/workspaces`. The mod deletes it, and Omarchy rebuilds it when it next loads its config without the mod. After undo and reload, your workspaces may be renumbered into per-monitor blocks again, and windows may change workspace numbers. That's Omarchy's normal behaviour coming back.
- **Remove ModJolt entirely:** `~/.local/share/modjolt/current/install.sh --uninstall` (or `./modjolt-0.4.0-rc.2/install.sh --uninstall`). Run `modjolt use --off` first. The uninstaller removes the program and the agent instructions listed in step 2 (an empty `~/.gemini/GEMINI.md` can remain). It leaves `~/modjolt` (your copy of Omarchy) and `~/.local/state/modjolt` (ModJolt's undo journal) alone; you can delete them yourself.

---

## 6. After an Omarchy update

ModJolt never updates anything in the background. After `omarchy update`:

- `modjolt status` reports the overlay as **NOT verified** on the new version.
- `modjolt use --overlay` refuses and writes nothing.
- The files that are already installed stay as they are.

You have two choices:

- **Check the mod on the new version:** `modjolt update <new commit or tag>`, then `modjolt config version --pin`, then `modjolt use --overlay`.
- **Take it out:** `modjolt use --off`.

`modjolt update` may also warn that the new version "changes how the app stores its data" and suggest a backup. For Omarchy, those are Omarchy's own migrations, which `omarchy update` has already run on your machine; ModJolt's copy runs nothing of them. If the files on disk are already what the mod writes, `modjolt use --overlay` says `already installed … nothing to write`.

We tested this twice, on edge, in the VM (the second time with this release, to 8329a59).

---

## 7. EXPERIMENTAL, and what is not supported

**Verified, in a VM only.** Omarchy edge on aarch64 in QEMU, with Hyprland 0.57.2 and one virtual display plus a virtual second output. In that VM we tested:

- this guide, step by step, with the released ModJolt 0.4.0-rc.1 from a fresh VM (2026-12-13); 0.4.0-rc.2 differs only by a verification-integrity fix, and its test suite passed on Linux in VMs, but this guide has not been re-run step by step with rc.2. The two `gh release verify…` commands were run on a Mac, not in the VM;
- creating the mod, checking it in the sandbox, and installing it into `~/.config`;
- the real Hyprland session after `hyprctl reload`: global numbers, no renumbering on unplug and replug, no config errors;
- undo, byte for byte;
- recovery after an install that was killed part way;
- an Omarchy edge update, with the refusal and the carry-over described in section 6;
- import into a fresh VM;
- with bubblewrap removed, the checks refuse to run.

**Not verified. You would be the first:**

- real hardware of any kind: x86_64, GPUs (Intel, AMD, Nvidia), real monitors and EDID, docks that rename connectors, laptop panels and lid/clamshell, hotplug timing, mirrored outputs, real keyboards;
- Omarchy's **stable** channel, and every Omarchy version other than edge `f72858e`, `b100d51` and `8329a59`;
- **Hyprland live reload.** In the VM, Hyprland picked up the change by itself as soon as the files were written, both on install and on undo. We haven't seen that on real hardware. In both directions, run `hyprctl reload` or log in again to be sure;
- the checks don't start a compositor. They run Omarchy's real Lua configuration under a model of Hyprland's API, plus Hyprland's own `--verify-config`. The model matched the real session in the VM, but not on hardware;
- a full `omarchy update` on a normal disk (the VM needed `OMARCHY_UPDATE_FORCE=1` because of low disk space).

**Not supported:**

- changes to the operating system, `/usr`, packages, boot or login. Overlays write only under your home folder;
- running without bubblewrap: refused, by design;
- WSL2 and Windows.

**Your own mods versus someone else's.** A mod someone else shares with you (a `.tgz`, a folder or a link) never runs until **you** approve it, typed in your own terminal with `modjolt approve <mod>`. That approval also shows the exact file-by-file plan for your `~/.config`. ModJolt refuses an approval that comes from an AI agent. We never gave this approval in our tests, so it's a step only you can take, if you choose to.

---

## 8. Reporting results (privately)

Send your report privately, as a reply to the conversation in which we sent you this guide, not as a public post. If you found this guide on your own, open an issue at https://github.com/modjolt/modjolt/issues with the checklist below, after removing anything private. **Don't include secrets:** no tokens, passwords, `gh auth` output, SSH keys, or files from `~/.ssh`, `~/.gnupg` or `~/.config/gh`. Please read your paste before you send it.

Checklist. Copy it and fill it in:

- [ ] `uname -m`, `uname -r`, `omarchy-version` / `pacman -Q omarchy hyprland bubblewrap lua nodejs`
- [ ] channel (stable or edge), laptop or desktop, GPU vendor, number of monitors, dock yes or no
- [ ] which path you used in step 4.1 (A or B)
- [ ] `sha256sum -c` and both `gh release verify…` results: pass or fail (just the result, no `gh` account details)
- [ ] `modjolt doctor` output and exit code
- [ ] output of `modjolt import omarchy-global-workspaces` and `modjolt use --overlay --preview`
- [ ] `modjolt status` after install, and `hyprctl configerrors`
- [ ] did Super+1/2 and unplug/replug behave as described? Did the bar show 1-10 everywhere?
- [ ] did the change take effect without `hyprctl reload`? (yes / no / didn't try)
- [ ] `modjolt use --off`: was `hyprland.lua` back as before (`sha256sum -c ~/hypr-before.sha256`)?
- [ ] anything that surprised or worried you, and the first step where output didn't match this guide
- [ ] the change you actually want, if it isn't this one

If a command fails, the full output of that one command is most useful. ModJolt's own logs for a check are under `~/modjolt/omarchy/.apex/logs/`. Look through them before you send them: they shouldn't hold anything personal, but they're on your machine and they're yours to check.
