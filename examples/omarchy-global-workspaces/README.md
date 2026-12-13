# Omarchy: global workspaces 1-10 on every monitor

A config overlay for [Omarchy](https://github.com/omacom/omarchy) (discussion #17647): workspaces 1-10 are shared by every monitor again. Super+1 goes to workspace 1 from whichever monitor you are on, an app keeps its workspace number when a monitor is plugged or unplugged, and the bar labels workspaces 1-10 on every monitor.

It changes no file Omarchy owns (`/usr/share/omarchy`, `/usr/bin`). It is two things in your own `~/.config/hypr`:

- `global-workspaces.lua`, a new file: loaded after Omarchy's defaults, it replaces the actions of Omarchy's `o.workspaces` (per-monitor blocks of ten) with plain global ones, makes its renumbering a no-op, binds the 34 workspace keys again with the same keys and descriptions, and removes `~/.local/state/omarchy/monitors/workspaces` (the per-monitor block file the bar labels from; the user override in the discussion removed the file's old name, `monitor-workspaces`, so the bar kept labelling per monitor).
- three lines at the end of your `~/.config/hypr/hyprland.lua` (a comment, an empty line and `require("hypr.global-workspaces")`), appended to your own file whatever else it holds (the `append` strategy); your other changes stay, and `modjolt use --off` takes out exactly those three lines, also after you edited the file since.

## Use it

```sh
modjolt get omacom/omarchy f72858ea31f952104db565c87a60aa233339377a   # the commit of your installed Omarchy
cd ~/modjolt/omarchy
modjolt config overlay config ~/.config
modjolt config version "pacman -Q omarchy hyprland"
modjolt config version --pin          # only if that is the version the copy was made from
modjolt import omarchy-global-workspaces
modjolt use --overlay --preview       # every file and line it would write; nothing written
modjolt use --overlay                 # writes the two files; then: hyprctl reload
modjolt use --off                     # puts both files back exactly as they were
```

**EXPERIMENTAL.** Verified only in a VM (aarch64, Omarchy's `edge` channel), never on a real user's machine.

**Another Omarchy version installed?** The commands above are for Omarchy at commit `f72858e` (the commit this mod was made on). For another version, make the copy at `f72858e` as above, then move it to yours before installing: `modjolt update <your Omarchy commit or tag>` (it carries the mod and re-runs every check), then `modjolt config version --pin`, `modjolt use --overlay --preview` and `modjolt use --overlay`. This route was tested once, on `edge` from `f72858e` to `b100d51` (below). If a check fails after the update, nothing is written; keep what you have.

Needs `bubblewrap` (`sudo pacman -S bubblewrap`; the aarch64 edge image tested already had it, as a dependency of glycin and webkit2gtk) and Lua 5.5 (`lua`, installed with Omarchy). Without bubblewrap the checks do not run at all.

## What the checks prove, and how

The checks run isolated (bubblewrap): no network, the real home folder and `/run` (the session's Hyprland and D-Bus sockets) closed. Each builds a private home under `$TMPDIR` from the copy's `config/` (Omarchy's user-config template at the pinned commit, with the mod) and loads Omarchy's real Lua configuration with `OMARCHY_PATH` set to the copy.

| Check | Kind | What it asserts |
|---|---|---|
| `workspaces` | proof (fails on stock Omarchy) | with a second monitor plugged in: Super+1/2/3 from either monitor land on workspaces 1/2/3 (stock: 11/12/13 on the second), Super+Shift+4 moves a window to 4, and nothing is renumbered by a reload or an unplug and replug |
| `bar-labels` | proof | starting from the block file stock Omarchy leaves behind, no monitor is left on a block other than the first (stock: the second monitor on block 1, labelled 11-20) |
| `config-loads` | guard | `Hyprland --verify-config` (Hyprland itself) reports `config ok` for the whole configuration |
| `bindings-unchanged` | guard | every key binding and its description is exactly stock Omarchy's (248 at `f72858e`; 251 at `b100d51`) |

**Honest limit:** the checks do not start a compositor. A private headless Hyprland cannot run inside the sandbox (see `docs/PLATFORMS.md`: aquamarine 0.16 will not start headless-only, its nested backend needs protocol versions sway 1.12 and weston 15 do not offer, and a `vkms` device is taken over by the running session). So `checks/stand-in.lua` runs Omarchy's real configuration under a stand-in for Hyprland's Lua API (`hl`) that models monitors, workspaces, focus, windows and the dispatchers the workspace code uses. The stand-in was checked against the real compositor: in the lab VM's real Hyprland session the same scenario gave the same numbers, stock and with the overlay (below).

## Verified in the lab VM, and what needs real hardware

Lab: the official Try Omarchy aarch64 `edge` image (omarchy-dev 4.0.0.r8675.gf72858e, Hyprland 0.57.2, kernel 7.3.6) in QEMU on Apple silicon, one virtual display (virtio-gpu, software rendering), SSH only.

Verified there:
- create (`modjolt new`, checks fail before the change: 2 proofs fail, 2 guards pass; `modjolt save`: VERIFIED), all checks isolated by bubblewrap 0.13.1;
- install into the real `~/.config/hypr` (`modjolt use --overlay`), then the VM's real Hyprland session after `hyprctl reload`, with a second output made by `hyprctl output create headless` and keys dispatched as the keybindings do (`hyprctl dispatch 'o.workspaces.focus(N)'`): stock gave 11/12 on the second monitor and renumbered on replug; with the overlay 1/2 and no renumbering, `hyprctl configerrors` empty, the block file gone, the second monitor's bar listing workspaces 1-5 with workspace 1 (whose window is on the first monitor) shown as occupied;
- undo (`modjolt use --off`: `hyprland.lua` byte-identical to before, the added file gone), recovery after a process killed between the two files, a failure part way, and an undo refused when the user changed a file ModJolt wrote;
- an Omarchy update (`omarchy update`, edge: omarchy-dev 4.0.0 f72858e to 4.6.0 b100d51, 329 commits; Hyprland 0.57.2-10 to -18): `modjolt status` reported the overlay as NOT verified on the new version and `modjolt use --overlay` wrote nothing; `modjolt update b100d51…` carried the mod with all four checks green, the two proofs still failing on stock b100d51; after `--pin` the overlay counts as verified there, and the real session after the reboot gave the same global numbers with no configuration errors. (Had a check failed, the copy would have stayed as it was and the choice been the user's: keep the installed files, or `modjolt use --off`.) The update needed `OMARCHY_UPDATE_FORCE=1`: the VM disk has 8 GB free and Omarchy asks for 10;
- export (`modjolt export --tar`), then in a fresh VM state: importing the downloaded `.tgz` stops before anything runs until the user approves it in their own terminal (`modjolt approve`, a person's step, not done here); the same mod as the bundled example imported, checks re-run isolated, installed, and the real session gave global numbers; with bubblewrap removed, a check that had not run yet was refused.

Needs real hardware or users (not verified):
- physical monitors and docks (identity from EDID make/model/serial; docks that rename connectors; a laptop panel `eDP-*` that Omarchy puts first), hotplug timing, mirrored outputs;
- GPUs and drivers (Intel, AMD, Nvidia), real key presses on real keyboards (the VM used `hyprctl dispatch`; keys through QEMU were verified separately in the lab), the bar on real multi-monitor layouts;
- x86_64 and Omarchy's stable channel (only aarch64 `edge` was run), and Omarchy's full update flow on a machine with the 10 GiB it asks for;
- Hyprland's automatic reload when a configuration file changes: never observed; only `hyprctl reload` was used after installing.
