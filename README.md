<!-- ModJolt public landing page. The FEATURED_MODS and CATALOG blocks are generated from the catalog (render-catalog.py); the VERIFIED_INSTALL request is the pyenv one verified on macOS with 0.4.0-rc.2 (2026-12-13); do not put a browser-check mod back in that block until a Mac can finish it. Positioning: docs/brand (hero, signature visual, demo) are made by positioning.py from real verification screenshots. -->
<p align="center">
  <img src="docs/brand/landing/hero.png" alt="ModJolt, vibe modding. Make the feature. Keep the change. Don't rebuild it. Make it yours. Shown: real screenshots of Uptime Kuma, Swagger UI and drawDB, each with a ModJolt mod." width="100%">
</p>

<h3 align="center">Imagine the world of game modding, but for the open-source apps you use every day. Powered by AI.</h3>

<p align="center"><strong>The software you use every day no longer has to stop at the features its developers chose to build.</strong></p>

<p align="center">Add the features you've always wanted. Install mods made by others. Combine them to make an app uniquely yours.<br>And when the original software evolves, ModJolt helps you keep those customizations working.</p>

<p align="center"><img src="docs/brand/landing/make-it.png" alt="Make it yours: create the features you want in software you already love. Make it shareable: install, combine, remix and share reusable features. Make it last: verify your mods and maintain them as the app evolves." width="720"></p>

<p align="center"><strong>Your AI agent writes the change. ModJolt makes it reusable.</strong></p>

<p align="center">Your coding agent can already change an app. ModJolt turns that change into a <strong>mod</strong>, like a mod for a game: one feature that others can install, stack with other mods, remix and share. Inside it travel what it's for, the code, behavior checks and the exact app version, so it can be verified and kept working. <strong>Share the feature. Not the fork.</strong></p>

<p align="center">
  <a href="#real-requests-working-solutions"><strong>→ Explore mods</strong></a> <sub>find a finished feature and install it</sub><br>
  <a href="#create-your-own"><strong>→ Create your own</strong></a> <sub>install ModJolt, then describe your feature</sub>
</p>

<p align="center"><sub>Open source · Local-first · No ModJolt account · Public preview for Claude Code on macOS (Apple silicon) and Linux (verified in virtual machines) · <a href="#before-you-start">What you need</a> · <a href="docs/QUICKSTART.md">Quickstart</a> · <a href="SECURITY.md">Security</a></sub></p>

<a name="explore-the-mods"></a><a name="real-requests-working-solutions"></a>

## Real requests. Working solutions. What would you change?

People asked these apps for these features, often for years. Each mod below adds one to **your own local copy** of the app, and each picture is a real screenshot from the mod's verification run. They show what's possible, not the limit: you don't need an existing mod to start. [Start with your own idea](#create-your-own). These are official mods, built by the ModJolt project; community mods are [listed separately](#the-catalog).

<!-- FEATURED_MODS:BEGIN -->
<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/uptime-kuma-status-ping-chart"><img src="docs/catalog/cards/status-ping-chart.jpg" alt="Screenshot: Uptime Kuma with the status-ping-chart mod. Ping charts on your status page." width="100%"></a><br>
      <strong>Uptime Kuma</strong><br>
      A status page shows up or down, not slow. Now visitors can open each monitor's response-time chart.<br>
      <a href="https://github.com/modjolt/uptime-kuma-status-ping-chart"><strong>Get the mod →</strong></a><br>
      <sub>Verified on 2.5.13 · macOS: no · Linux: verified (VM) · asked for in <a href="https://github.com/louislam/uptime-kuma/issues/637">uptime-kuma#637</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/json-server-delay"><img src="docs/catalog/cards/delay.jpg" alt="Screenshot: json-server with the delay mod. Test your front end against a slow API." width="100%"></a><br>
      <strong>json-server</strong><br>
      v1 dropped --delay, so a slow API meant throttling the whole browser. Now one flag delays just the mock API.<br>
      <a href="https://github.com/modjolt/json-server-delay"><strong>Get the mod →</strong></a><br>
      <sub>Verified on v1.0.0-beta.15 · macOS: yes · Linux: verified (VM) · asked for in <a href="https://github.com/typicode/json-server/issues/1545">json-server#1545</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-dot-grid"><img src="docs/catalog/cards/dot-grid.jpg" alt="Screenshot: Excalidraw with the dot-grid mod. Draw on dot-grid paper." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      <a href="https://github.com/modjolt/excalidraw-dot-grid"><strong>Get the mod →</strong></a><br>
      <sub>Verified on v0.18.1 · macOS: yes (Linux VM) · Linux: verified (VM) · asked for in <a href="https://github.com/excalidraw/excalidraw/issues/6773">excalidraw#6773</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-isometric-grid"><img src="docs/catalog/cards/iso-dot-grid.jpg" alt="Screenshot: Excalidraw with the iso-dot-grid mod. Sketch 3D shapes on isometric dot paper." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      <a href="https://github.com/modjolt/excalidraw-isometric-grid"><strong>Get the mod →</strong></a><br>
      <sub>Verified on v0.18.1 · macOS: no · Linux: verified (VM)</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-arrowhead-size"><img src="docs/catalog/cards/arrowhead-size.jpg" alt="Screenshot: Excalidraw with the arrowhead-size mod. Make arrowheads smaller or larger, per arrow." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      <a href="https://github.com/modjolt/excalidraw-arrowhead-size"><strong>Get the mod →</strong></a><br>
      <sub>Verified on v0.18.1 · macOS: yes (Linux VM) · Linux: verified (VM) · asked for in <a href="https://github.com/excalidraw/excalidraw/issues/6712">excalidraw#6712</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-paste-table"><img src="docs/catalog/cards/paste-table.jpg" alt="Screenshot: Excalidraw with the paste-table mod. Paste spreadsheet cells as a hand-drawn table." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      <a href="https://github.com/modjolt/excalidraw-paste-table"><strong>Get the mod →</strong></a><br>
      <sub>Verified on v0.18.1 · macOS: yes (Linux VM) · Linux: verified (VM) · asked for in <a href="https://github.com/excalidraw/excalidraw/issues/3762">excalidraw#3762</a></sub>
    </td>
  </tr>
</table>

*Real screenshots of each mod running in its app, taken during the mod's verification run.*

**[See all 34 mods for 25 apps ↓](#the-catalog)**
<!-- FEATURED_MODS:END -->

<a name="keep-it"></a>

## Your apps evolve. Your mods can evolve with them.

**An upstream update shouldn't mean starting over.**

<p align="center"><img src="docs/brand/landing/keep-it.png" alt="Your app today: version 1 with your mods, pinned and working. 1, a new release upstream: you choose when to move. 2, verify on version 2: each mod's checks run. 3, repair if needed: your agent helps, guided by the checks. Then either verified, version 2 with your mods, or not verified, and your working version 1 stays. Nothing updates in the background. Checks catch what they test; undo restores code, not app data." width="100%"></p>

- **The app ships a new release.** Your customized app doesn't change. It stays on the exact version your mods were verified on, and keeps working.
- **You choose when to move.** Ask your agent: *"Update my app to the new release and keep my mods."* Nothing updates in the background.
- **Every mod is checked on the new version.** If a check fails, ModJolt stops and shows what broke, and your agent uses that to help repair the mod. Checks catch the behavior they test, not everything.
- **Verified, or keep what works.** While the update is checked and repaired, the app you run stays on your last working version. If the update can't be verified, you go back to that version in one step. That restores code, not the app's stored data, so back up first when ModJolt warns that a release changes how data is stored.

<sub>Real example, in the demo below: Excalidraw 0.18.0 → 0.18.1; both grid mods' checks passed again with no repair.</sub>

<a name="ai-made-software-easy-to-change-keeping-those-changes-is-the-hard-part"></a>

## Why a mod, not just a change

**AI made software easy to change. Keeping those changes is the hard part.** Ask your AI agent to add a missing feature to an app, and it works today. Then:

- **the app releases an update,** and your change has to come along;
- **you want someone else's customization** next to yours;
- **a friend wants the same feature.**

Now the change has to be understood, kept, combined, tested and handed over. Your agent can do each of those by hand, every time. ModJolt gives it a structured workflow for the whole lifecycle instead: the change becomes a **mod**, a small package that carries what the feature should do, the code, the checks that show it works and the exact app version it was built on. That is what lets the next update, the next mod and the next person build on it.

*Already keep a branch or a patch stack with tests?* Then a mod will look familiar: it is a patch, checks and a small manifest. What ModJolt adds is the workflow around them, run by your agent: checks that must **fail without the change** before they count, pins to the exact app version and to any mods it builds on, **your own approval in your Terminal** before someone else's code runs, checks and builds in the operating system's sandbox (macOS or Linux), and a pinned link with a copy-paste request for the next person. Repairs after an update are still done by your agent, with the checks telling it what broke.

<p align="center"><img src="docs/brand/landing/make-keep-share.gif" alt="A 36-second story: a cover showing Excalidraw with isometric dots, then Excalidraw as it ships with grid lines; the request for a dot grid; the dot grid working; the mod's folder on GitHub with its intent, code change, checks and pins; a second mod by another author adding isometric dots on top; the pinned link someone else pastes; Excalidraw updating from 0.18.0 to 0.18.1 with both mods' checks passing again without repair; and the line Make the feature. Keep the change." width="100%"></p>

<p align="center"><sub>Real screenshots and checks from the mods' verification runs, assembled into a slideshow. The update in scene 7 happened on 2026-12-11 with ModJolt rc.19; it was a patch release, and bigger updates are more likely to need repair. The two mod authors are simulated personas; approvals happen in your own Terminal and are not shown. <a href="docs/images/DEMO-NOTES.md">How the demo was made</a>.</sub></p>

## Share the feature. Not the fork.

<p align="center"><img src="docs/brand/landing/share-the-feature.png" alt="Diagram. My customized app: the app version 1 with two mods on top, your feature and a friend's mod. Then: 1 upstream update, version 2 is out; 2 verify behavior, each mod's checks run again; 3 repair if needed, your agent helps fix what fails; 4 keep a working version, if not verified the old one stays. Result: the app version 2 with both mods, checks passed. To share it: a fork is the whole customized app, hard to update and combine; a mod is one feature and one pinned GitHub link that others can install, combine or build on." width="100%"></p>

A customized copy of an app (a fork) mixes every change you made with everything the app's authors make. A mod keeps **one feature** on its own, so you can carry it to the next release, combine it with other people's mods, and share it as a link pinned to the exact version you checked.

An update can still need repair, and some won't be practical: see [Keep it](#keep-it).

<sub>**Words used here:** *upstream* is the app's own project; a *fork* is a whole copy of the app with your changes mixed in; a *pinned* link points to one exact version, so what you install is what was checked.</sub>

## What's in a mod

<p align="center"><img src="docs/brand/landing/a-mod-is.png" alt="A mod equals: what it should do (intent.md, for example: crow's foot notation as a View menu setting, off by default), plus the code change (patch.diff, the edit to the app's source on its own), plus checks (checks folder: drive the real app, fail without the mod and pass with it), plus what it was built on (mod.json: drawDB v1.9.0, the exact commit and any mods it builds on)." width="100%"></p>

This gives your agent more than a diff: a reusable customization that knows what it is for, what it is compatible with and how to tell that it still works. A change counts as working only when its check **fails without it and passes with it**. Checks cover the behavior they test; they are not a security audit and not a promise that every future update will work. ([How a mod is stored](spec/mod-format.md).)

<details>
<summary><strong>See the real thing: the crow's foot mod's <code>mod.json</code> (excerpt)</strong></summary>

```json
{
  "id": "crows-foot",
  "app": "drawdb-io/drawdb",
  "base": {
    "ref": "v1.9.0",
    "sha": "a249c7fb730c2de9b5c2ce6e863f2ea7344ac372"
  },
  "requires": [],
  "checks": [
    {
      "name": "crows-foot-drawn",
      "run": "node \"$MODJOLT_CHECKS/crowsfoot.mjs\" shown"
    },
    {
      "name": "default-unchanged",
      "run": "node \"$MODJOLT_CHECKS/crowsfoot.mjs\" unchanged"
    }
  ],
  "guards": [
    "default-unchanged"
  ],
  "evidence": {
    "state": "verified",
    "proven": [
      "crows-foot-drawn"
    ],
    "guards": [
      "default-unchanged"
    ],
    "on": {
      "version": "v1.9.0",
      "commit": "a249c7fb730c2de9b5c2ce6e863f2ea7344ac372",
      "os": "darwin-arm64",
      "node": "22.22.1",
      "date": "2026-12-12"
    }
  }
}
```

The whole mod, with its `intent.md`, `patch.diff` and the checks' code, is at [modjolt/drawdb-crows-foot](https://github.com/modjolt/drawdb-crows-foot/tree/main/crows-foot).

</details>

<a name="try-a-mod-today"></a><a name="try-it"></a>

## Try a mod

Pick a mod from the [gallery](#real-requests-working-solutions) or the [catalog](#the-catalog) and paste its request into Claude Code: every mod page has one, pinned to that exact mod. The request below is the one to start with on a Mac. It adds an opt-in to [pyenv](https://github.com/pyenv/pyenv): with `PYENV_PYPROJECT=1`, a project that has no `.python-version` gets the highest installed Python that satisfies `requires-python` in `pyproject.toml`. Its checks passed on the maintainers' Mac on 2026-12-13. Timed again that day from a clean home on an internal disk: under half a minute to the approval prompt, then your own approval, then about 40 seconds of checks. No browser and no build.

<a name="before-you-start"></a>**Start here if you are on a Mac.** The request below is pyenv. It needs no browser and no build. With `PYENV_PYPROJECT=1`, a project that has no `.python-version` gets the highest installed Python that satisfies `requires-python`. Its checks passed on the maintainers' Mac on 2026-12-13. Under half a minute to the approval prompt, then your own approval, then about 40 seconds of checks.

**The pictures above are real.** A card that says **macOS: yes** finishes on a Mac the same way pyenv does. A card that says **macOS: yes (VM)** needs one extra step: install Lima yourself (`brew install lima`), then `modjolt vm setup` once (about 0.4 GB, about 3.5 minutes). Those checks then run in ModJolt's Linux VM and are labelled **VERIFIED (Linux VM on this Mac)**, never as native macOS. Nobody outside the project has completed that VM path yet. Without Lima, that import stops after your approval and `modjolt abort` leaves the mod out. A card that says **macOS: no** is not a Mac install. Linux support is verified in virtual machines only, not on real hardware or a desktop. Details: [docs/PLATFORMS.md](docs/PLATFORMS.md).

**What you need:** Claude Code, Node.js 22 (not 25), git, and the GitHub CLI (`gh`, signed in to any GitHub account, so the release can be verified). There is no ModJolt account. A few hundred MB for the pyenv request. On Linux, bubblewrap, and Chromium from your distribution for browser checks. WSL2 and Windows are not supported. **Time for pyenv:** under half a minute to the approval prompt on an Apple silicon Mac, then however long you spend reading the change, then about 40 seconds of checks.

**Already in Claude Code?** Add the workflow with no directory listing and no extra account:

```text
/plugin install modjolt --marketplace modjolt/plugin
```

That installs instructions from [modjolt/plugin](https://github.com/modjolt/plugin). It does not install the `modjolt` command, and it does not download an app. The request below still does, and you still approve the mod yourself.

<!-- VERIFIED_INSTALL:BEGIN -->
```text
Give me pyenv/pyenv with this exact mod: https://github.com/modjolt/pyenv-pyproject/tree/686e582a12feda02aa734bc4a311f36f35c1ca6c/pyproject and nothing else. If ModJolt is not installed, get it only from its official release https://github.com/modjolt/modjolt/releases/tag/v0.4.0-rc.4 and, before installing, verify the release and asset attestations with gh and check that the archive's SHA-256 is 0157dd5af28eb511f6777d3ef3fb35b0e6e86d9928a8ddb3c059999b18410053. Use a fresh copy of the pyenv version the mod names. Show me what the mods change and stop for my own approval before any third-party code runs. Then open the working app. Stop if any verification fails.
```

Your agent verifies and installs ModJolt, downloads pyenv v2.9.0 into a new folder, fetches this mod, and shows you what it changes. **You approve it yourself, in your own Terminal window.** Nothing in the mod runs before that. Then the checks run. With `PYENV_PYPROJECT=1`, `pyenv version` names the Python it picked from `pyproject.toml`. Without that variable, pyenv behaves as it does today. `.python-version` still wins.

**Using the [Claude Code plugin](#claude-code-plugin)?** Then ModJolt is already installed and the request skips that part. **Want a different mod?** Every mod's page has its own copy-paste request, pinned to that exact mod. Want only ModJolt? Use the [install-only request](docs/QUICKSTART.md#install-only). New to this? The [step-by-step first-time guide](docs/QUICKSTART.md) walks through every screen.

<details>
<summary><strong>What you need, and how long it takes</strong></summary>

<br>

**Tested on:** this mod's checks passed on the maintainers' Apple silicon Mac on 2026-12-13. This page installs ModJolt 0.4.0-rc.3. The clean-home timing that day was macOS 27.2, Node.js 22.22.1, git, and `gh` signed in. This mod is not yet verified on Linux. Chrome is not used. Node 25 and newer are not supported. Intel Macs, Linux on real hardware, Windows, WSL2 and other coding agents are not tested. ModJolt itself is free; your AI agent may have its own subscription or usage costs.

**Time:** under half a minute from a clean home to the approval prompt (download and verify the release, install ModJolt, fetch pyenv v2.9.0). The import then stops and prints `modjolt approve pyproject`. The checks themselves took about 40 seconds when timed on the published patch (5 seconds for the new behaviour, 32 seconds to confirm 346 existing commands stay unchanged). You still read the three changed files and approve them yourself; that approval is not timed and cannot be skipped.

> **Excalidraw 0.18.0 is affected by [GHSA-39h7-pwv7-rc3x](https://github.com/excalidraw/excalidraw/security/advisories/GHSA-39h7-pwv7-rc3x), fixed in 0.18.1.** Earlier links to the grid mods (commits `4b01d47` and `486f63e`) were made on 0.18.0 and are kept only so old links keep resolving: don't use them for new copies. The README inside the v0.3.0-rc.18 release still shows the old link: use this page, or the README of a newer release.

</details>
<!-- VERIFIED_INSTALL:END -->

<a name="what-would-you-change"></a><a name="make-your-own"></a>

## Create your own

You don't need an existing mod or anyone's permission. Two steps in Claude Code, with the same setup as [above](#before-you-start).

<a name="claude-code-plugin"></a>**1. Install the ModJolt plugin** (recommended). In Claude Code, type:

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

That is the whole install: the plugin brings ModJolt's skill and its `modjolt` command. It needs Node.js 20 or newer and git; if Node.js is missing, Claude tells you what to install. From then on you just ask Claude, as in step 2. (Installed it earlier from `modjolt/plugin`? That also works; it is the older name.)

**Early access, what has not been checked yet:** the plugin was installed and its `modjolt` command run with Claude Code's own plugin tools in a clean configuration, but no signed-in, live Claude Code conversation has been tested yet. Approvals in our tests were given by a labelled test harness, not by a person: acceptance by a real user is still pending. The claude.ai plugin directory refuses plugins that ship a `bin/` folder, so this plugin is installed from GitHub as above, not from that directory. We have not yet measured ModJolt against asking Claude Code to change an app directly.

<details>
<summary><strong>CLI only / other agents (advanced)</strong></summary>

<br>

Without the plugin, for the `modjolt` command in your own terminal or for other agents: install from the release with its `install.sh`. In Claude Code, this request does it with the same release checks as the request above:

```text
Install ModJolt from its official release https://github.com/modjolt/modjolt/releases/tag/v0.4.0-rc.4 and, before installing, verify the release and the downloaded file with gh (gh release verify v0.4.0-rc.4 -R modjolt/modjolt, then gh release verify-asset v0.4.0-rc.4 <the file> -R modjolt/modjolt) and check the file against the release's published SHA-256 file. Stop if any check fails. Don't change my shell profile; tell me if a PATH change is needed.
```

</details>

**2. Describe your feature**, in your own words:

```text
Use ModJolt to add <my feature> to a fresh local copy of <my open-source app>.
Keep it as a reusable mod with behavior checks, let me approve anything third-party before it runs,
then verify the feature and show me the working app.
```

Installing ModJolt itself took about a second once the file was downloaded (3 runs). Most of the time after that is your app being installed, built and checked in isolation, so it depends on the app: about an hour the first time for a large web app like Excalidraw; in our simulated tests, a new option for Prettier took about 8 minutes of agent time ([evidence](docs/EVIDENCE.md)).

**Build on someone else's mod:**

```text
Add my own idea on top of this mod: <your idea>. Keep the original mod as a pinned dependency, verify the new behavior separately, and prepare a GitHub-ready export for me to review.
```

**When the app releases a new version:**

```text
Update my customized app to the new release, keep my mods, and keep my current working version if they can't be verified.
```

Each mod's checks run again on the new version. If a check fails, your agent can help repair the mod; if it can't be verified, your working version stays.

<sub>The Excalidraw request was tested end to end on a Mac with an earlier release (with 0.4.0-rc.2 see *Which systems*), and the CLI-only install request uses the same release checks. The requests to create, build on and update are examples to adapt in your own words, not tested scripts. If the app already has a setting or plugin that does what you want, use that instead. Not every app or change fits: ModJolt is a public preview, tested on the setup above.</sub>

## The catalog

<!-- CATALOG:BEGIN -->
**20 of 34 mods are ready to use today**: someone else can install and verify them with ModJolt 0.4.0-rc.4, natively on macOS, in ModJolt's opt-in Linux VM on a Mac, or on Linux as verified in our Debian VM. The other 14 are published with their checks and evidence, but are **waiting** for a verified way to install them; they don't count as ready until they have one.

| App | Mod | What you get | Verified on | macOS / Linux | Ready |
|---|---|---|---|---|---|
| **[Excalidraw](https://github.com/excalidraw/excalidraw)** | [dot-grid](https://github.com/modjolt/excalidraw-dot-grid) | Dot-grid paper instead of grid lines, switchable from Excalidraw's own menu. | v0.18.1 | yes (Linux VM) / verified (VM) | **ready** |
|  | [iso-dot-grid](https://github.com/modjolt/excalidraw-isometric-grid) | Isometric dot paper for sketching 3D boxes and isometric diagrams. | v0.18.1 | no / verified (VM) | **ready** |
|  | [arrowhead-size](https://github.com/modjolt/excalidraw-arrowhead-size) | Small / Medium / Large arrowheads per arrow, from the properties panel; Medium is stock; saved in the drawing. | v0.18.1 | yes (Linux VM) / verified (VM) | **ready** |
|  | [paste-table](https://github.com/modjolt/excalidraw-paste-table) | Paste cells copied from a spreadsheet (Google Sheets, Excel) as a grouped hand-drawn table; chart pasting, text and elements unchanged. | v0.18.1 | yes (Linux VM) / verified (VM) | **ready** |
|  | [corner-roundness](https://github.com/modjolt/excalidraw-corner-radius) | Small, medium or large corner radius for round rectangles, per rectangle. | v0.18.1 | yes (Linux VM) / verified (VM) | **ready** |
| **[Swagger UI](https://github.com/swagger-api/swagger-ui)** | [oauth-scopes](https://github.com/modjolt/swagger-ui-oauth-scopes) | The OAuth scopes each operation requires, shown next to its padlock in Swagger UI. | v5.36.0 | no / known issue | waiting |
|  | [model-links](https://github.com/modjolt/swagger-ui-model-links) | Deep links to schemas in Swagger UI: a URL per schema and a jump icon next to every $ref type. | v5.36.0 | no / known issue | waiting |
|  | [example-placeholders](https://github.com/modjolt/swagger-ui-example-placeholders) | Parameter examples show as placeholders in Try it out instead of being sent as values; defaults still fill in. | v5.36.0 | no / known issue | waiting |
|  | [lock-icon](https://github.com/modjolt/swagger-ui-lock-icon) | Swagger UI padlocks closed until you authorize, open after, like a real lock. | v5.36.0 | no / known issue | waiting |
| **[CyberChef](https://github.com/gchq/CyberChef)** | [brotli](https://github.com/modjolt/cyberchef-brotli) | Brotli Compress and Brotli Decompress operations in CyberChef, lazily loaded. | v11.7.0 | no / verified (VM) | **ready** |
|  | [zstd](https://github.com/modjolt/cyberchef-zstd) | Zstd Compress and Decompress operations in CyberChef, with Detect File Type and Magic support. | v11.7.0 | no / not yet | waiting |
|  | [svg](https://github.com/modjolt/cyberchef-svg-render) | Render Image shows SVG safely (as an image, no scripts run), with an optional background. | v11.7.0 | no / verified (VM) | **ready** |
| **[ATT&CK Navigator](https://github.com/mitre-attack/attack-navigator)** | [start-view](https://github.com/modjolt/attack-navigator-start-view) | Choose ATT&CK Navigator's matrix layout from the link or config.json, and its starting theme from config.json. | v5.3.2 | no / not yet | waiting |
| **[ChartDB](https://github.com/chartdb/chartdb)** | [comments-on-diagram](https://github.com/modjolt/chartdb-table-comments) | Table and column comments written on the ChartDB diagram (and in image exports). | v1.21.0 | no / not yet | waiting |
| **[commitizen](https://github.com/commitizen/cz-cli)** | [hook-first](https://github.com/modjolt/cz-cli-hook-first) | Run the git pre-commit hook before the commitizen prompt, so a failing hook doesn't discard your message. | v6.1.0 | not yet / verified (VM) | **ready** |
| **[cryptii](https://github.com/cryptii/cryptii)** | [base58](https://github.com/modjolt/cryptii-base58) | Base58 and Base58Check encoding in cryptii, with Bitcoin, Flickr, Ripple or custom alphabets. | v4.0.11 | yes (Linux VM) / verified (VM) | **ready** |
| **[Docusaurus](https://github.com/facebook/docusaurus)** | [code-wrap-default](https://github.com/modjolt/docusaurus-code-wrap-default) | A site-wide option to wrap Docusaurus code blocks by default, keeping the per-block toggle. | v3.10.2 | no / not yet | waiting |
| **[drawDB](https://github.com/drawdb-io/drawdb)** | [crows-foot](https://github.com/modjolt/drawdb-crows-foot) | Crow's foot notation for relationships in drawDB (View > Crow's foot notation). | v1.9.0 | no / known issue | waiting |
| **[fd](https://github.com/sharkdp/fd)** | [config-file](https://github.com/modjolt/fd-config-file) | fd reads default options from a config file named by FD_CONFIG_PATH (opt-in); the command line wins and --no-config skips it. | v10.5.2 | yes / not yet | **ready** |
| **[Flame](https://github.com/pawelmalak/flame)** | [simple-icons](https://github.com/modjolt/flame-simple-icons) | Brand icons from Simple Icons (si:github) for Flame apps and bookmarks, drawn like its Material Design icons. | v2.4.0 | no / not yet | waiting |
| **[GraphQL Voyager](https://github.com/APIs-guru/graphql-voyager)** | [export-image](https://github.com/modjolt/graphql-voyager-export-image) | Export GraphQL Voyager's schema graph as a self-contained SVG or a PNG at 1x/2x/4x. | v2.1.0 | no / verified (VM) | **ready** |
| **[Hollama](https://github.com/fmaclen/hollama)** | [edit-reply](https://github.com/modjolt/hollama-edit-reply) | Edit an assistant reply in Hollama, so later turns use the corrected text instead of the wrong answer. | 0.39.0 | no / not yet | waiting |
| **[Homer](https://github.com/homer-dashboard/homer)** | [collapsible-groups](https://github.com/modjolt/homer-collapsible-groups) | Collapsible service groups in the Homer dashboard, remembered per group; collapsed: true in config. | v26.12.1 | yes (Linux VM) / verified (VM) | **ready** |
| **[IT Tools](https://github.com/CorentinTh/it-tools)** | [uuid-v6-v7](https://github.com/modjolt/it-tools-uuid-v6-v7) | UUID v6 and v7 (RFC 9562) in the IT Tools UUID generator, in creation order. | v2024.10.22-7ca5933 | no / not yet | waiting |
| **[json-server](https://github.com/typicode/json-server)** | [delay](https://github.com/modjolt/json-server-delay) | A `--delay` option (in milliseconds) for json-server v1, removed upstream, to test front ends against a slow API. | v1.0.0-beta.15 | yes / verified (VM) | **ready** |
| **[Mermaid](https://github.com/mermaid-js/mermaid)** | [er-not-null](https://github.com/modjolt/mermaid-er-not-null) | An NN (NOT NULL) attribute key in Mermaid erDiagram, alongside PK, FK and UK. | mermaid@12.4.1 | no / not yet | waiting |
| **[mermaid-cli](https://github.com/mermaid-js/mermaid-cli)** | [watch](https://github.com/modjolt/mermaid-cli-watch) | mmdc --watch: re-render a Mermaid diagram every time the input file is saved. | 12.2.0 | yes (Linux VM) / verified (VM) | **ready** |
| **[Netron](https://github.com/lutzroeder/netron)** | [tensor-heatmap](https://github.com/modjolt/netron-tensor-heatmap) | See a weight tensor as a colour heatmap under its values in Netron's sidebar. | v9.4.0 | no / not yet | waiting |
| **[npm-check-updates](https://github.com/raineorshine/npm-check-updates)** | [changelog-links](https://github.com/modjolt/npm-check-updates-changelog-links) | Changelog or release-notes links for each package npm-check-updates wants to upgrade. | v23.1.1 | yes / verified (VM) | **ready** |
| **[pyenv](https://github.com/pyenv/pyenv)** | [pyproject](https://github.com/modjolt/pyenv-pyproject) | pyenv picks the Python version from pyproject.toml requires-python when a project has no .python-version (opt-in). | v2.9.0 | yes / not yet | **ready** |
| **[reveal.js](https://github.com/hakimel/reveal.js)** | [default-background](https://github.com/modjolt/revealjs-default-background) | One default background on .slides for every slide in reveal.js; a slide's own background still wins. | 6.0.2 | yes (Linux VM) / verified (VM) | **ready** |
| **[SVGOMG](https://github.com/jakearchibald/svgomg)** | [remove-data-attrs](https://github.com/modjolt/svgomg-remove-data-attrs) | A Remove data-* attributes switch in SVGOMG, off by default, for the data-name clutter Illustrator and Figma write. | main@f925656 | yes (Linux VM) / verified (VM) | **ready** |
| **[TensorFlow Playground](https://github.com/tensorflow/playground)** | [custom-data](https://github.com/modjolt/playground-custom-data) | Load your own CSV or JSON points into TensorFlow Playground and train on them. | 02469bd | yes (Linux VM) / verified (VM) | **ready** |
| **[Uptime Kuma](https://github.com/louislam/uptime-kuma)** | [status-ping-chart](https://github.com/modjolt/uptime-kuma-status-ping-chart) | Opt-in ping charts on Uptime Kuma status pages, with a public endpoint limited to the page's monitors. | 2.5.13 | no / verified (VM) | **ready** |

*macOS / Linux: where this mod works with ModJolt 0.4.0-rc.4 when you add it as someone else's mod. macOS **yes**: verified natively on a Mac. macOS **yes (Linux VM)**: its checks drive a browser, which ModJolt runs for someone else's code only on Linux; verified on a Mac in ModJolt's opt-in Linux VM (`brew install lima`, then `modjolt vm setup` once), labelled VERIFIED (Linux VM on this Mac), not native macOS. macOS **no**: not supported natively (browser checks) and not yet verified in the VM. Linux **verified (VM)**: verified in the maintainers' Debian 13 virtual machine, not on real hardware. **not yet** and **known issue** are explained on the mod's page. **Ready**: verified on at least one of these. Details: [PLATFORMS](docs/PLATFORMS.md).*
<!-- CATALOG:END -->

**More:** [the full catalog with the requests each mod answers](docs/CATALOG.md) · [community mods by topic](https://github.com/search?q=topic%3Amodjolt-mod+is%3Apublic+fork%3Atrue+-user%3Amodjolt&type=repositories) (made by others, not by ModJolt) · [reviewed examples](examples/NOTICE.md) for Prettier, fd and Gotify

Official mods are published by ModJolt, not made or endorsed by the apps' projects, and each is for your own local copy of the app. Community mods live in their authors' own repositories; topics are chosen by each author, so a search can be incomplete or include mods nobody has checked. Read a mod's page before you use it. Nothing found? Ask your agent "find a ModJolt mod for &lt;app&gt; that &lt;does what you want&gt;", or [make it yourself](#create-your-own).

## Share what you made

Made a feature someone else would love? Ask your agent:

```text
Share my mod with the community.
```

Your agent prepares a public repository under your own GitHub account and the exact plan: the name, the visibility, the files, the topics, the licence note. You approve it in your own terminal (`modjolt approve --publish <mod>`), which shows every file that would be sent; nothing is sent before that, and any change needs a new yes. You get a link pinned to that exact version, with a copy-paste request for the next person and the topics that let others find it (`vibe-modding`, `modjolt-mod`, `<app>-mod`).

ModJolt refuses to publish anything that looks like a secret or a path on your machine, a mod built on a parent that others cannot fetch, or into a repository it did not create. Commits use your GitHub noreply address. There is no central registry, review queue or ModJolt account. To make only a folder, without GitHub, ask for an export.

## Built for trust, not blind execution

- **Verified behavior.** A mod's own checks drive the real app. "Verified" means those checks pass: it is not a security certification, and not a run of the app's whole test suite.
- **Your consent.** Someone else's mod is code. Nothing of it runs until you approve it, in your own Terminal, after seeing what it changes. Terminal approval is not a hard barrier against an agent allowed to run any command as you: keep your agent's permission prompts on.
- **Isolation, then your rights.** Approved checks, installs and builds run in the operating system's sandbox (macOS `sandbox-exec`, Linux bubblewrap). The customized app you then open runs with your own rights, like any program you install.
- **Undo is code-only.** Rolling back restores code, not data the app stored. Use a fresh copy and disposable data for your first tries.

<details>
<summary><strong>The details</strong></summary>

<br>

This is an early-access preview, tested only on the setup above. ModJolt's checks and isolation are part of the product; they are not a security certification.

- **Before approval**, ModJolt only downloads someone else's mod and shows you what it changes. The approval covers exactly that content; any change to its code, checks, permissions or ModJolt's security policy asks again. ModJolt refuses approvals it can tell come from an agent, but a coding agent allowed to run any command as you could still work around that.
- **After approval**, its checks, the dependency install and the build run in the operating system's sandbox: your home folder, other projects and drives are closed, writes go only into the app copy, and there is no network, except the dependency download, which reaches package registries and runs no scripts; install and lifecycle scripts (the app's `prepare` included, with pnpm or Yarn) then run sandboxed without network. Your own mods, in a copy no one else's code ran in, install and build as you, not sandboxed, like running the commands yourself. If the sandbox is not available, nothing runs.
- **Once someone else's code has run in a project, ModJolt never trusts that project again by itself**, even after the mod is removed. The copy you actually run is built in its own sealed folder, which nothing that ran isolated can change.
- **The customized app then runs with your own rights**, like any program you install.

</details>

[Security model and limitations](SECURITY.md) · [Measured evidence and its limits](docs/EVIDENCE.md) · [Upgrade, roll back and uninstall](docs/UPGRADING.md)

## Tried it? Tell us (two minutes, optional)

- **It worked, or almost:** [report your install](https://github.com/modjolt/modjolt/issues/new?template=it-worked.yml). Real installs are how we learn what works.
- **Stuck:** ask in [Q&A](https://github.com/modjolt/modjolt/discussions/categories/q-a). We answer.
- **Want a feature in an app:** [request a mod](https://github.com/modjolt/modjolt/issues/new?template=mod-idea.md), or support for [an app or system](https://github.com/modjolt/modjolt/issues/new?template=new-app.yml).
- **Made a mod:** [share it](https://github.com/modjolt/modjolt/issues/new?template=share-mod.yml) or post it in [Show and tell](https://github.com/modjolt/modjolt/discussions/categories/show-and-tell).

## Get started, contribute, explore

[Quickstart](docs/QUICKSTART.md) · [Full catalog](docs/CATALOG.md) · [How a mod is stored](spec/mod-format.md) · [The guide your agent reads](skill/SKILL.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Report an issue](https://github.com/modjolt/modjolt/issues)

No ModJolt account, no ModJolt server, no telemetry; ModJolt never calls an AI model itself. ModJolt is an independent open-source project, not affiliated with or endorsed by the apps it modifies. Engine: [Apache-2.0](LICENSE), with [NOTICE](NOTICE). Each mod's code change follows the licence of the app it changes.

---

<p align="center">Vibe coding lets you build software. <strong>Vibe modding lets you make existing software your own.</strong></p>
