<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/wordmark-dark.svg">
  <img src="docs/brand/wordmark-light.svg" alt="ModJolt" width="240">
</picture>

# Don't rebuild it. Make it yours.

**Your favorite open-source apps, with the features you always wanted.** Turn the features you wish existed into reusable mods, using the AI coding agent you already use.

![The same sketch in Excalidraw: grid lines as it ships, then dot paper, then isometric dot paper, switched from Excalidraw's own menu](docs/images/modjolt-excalidraw-demo.gif)

*Real Excalidraw 0.18.1 with the two official demonstration mods below, switched from Excalidraw's own menu. A 30-second operator demo: idle time cut, approval simulated ([how it was made](docs/images/DEMO-NOTES.md)). The mods' authors, "Frankie" and "Hana", are simulated personas.*

**Your AI agent writes the change. ModJolt makes it reusable.**

- **Create:** ask for the feature you want, in your own words. ModJolt keeps it as a *mod*: your request, the code change, and a check that proves it works.
- **Remix:** combine mods, or build your idea on top of someone else's.
- **Keep:** carry your mods to the app's next release; they are checked again, and your working version stays if they can't be verified.
- **Share:** send someone a GitHub link to the mod you made. Nothing is published unless you publish it.

No ModJolt account, hosted service or separate model API key. You don't need an existing mod or a community to start: your own feature is a mod too.

### Try it

Copy this into **Claude Code** on your Mac:

```text
Give me Excalidraw with this exact mod: https://github.com/modjolt/excalidraw-isometric-grid/tree/1c8e343f252e2c7ef6ad4b41dc2f7231f55e4f95/iso-dot-grid and nothing else. If ModJolt is not installed, get it only from its official release https://github.com/modjolt/modjolt/releases/tag/v0.3.0-rc.22 and, before installing, verify the release and the downloaded file with gh (gh release verify v0.3.0-rc.22 -R modjolt/modjolt, then gh release verify-asset v0.3.0-rc.22 <the file> -R modjolt/modjolt) and check the file against the release's published SHA-256 file. Use a fresh copy of Excalidraw v0.18.1. Show me what the mods change and stop for my own approval before any third-party code runs. Then open the working app. Stop if any verification fails.
```

Your agent verifies and installs ModJolt, downloads Excalidraw 0.18.1 into a new folder, fetches the mod and the dot-grid mod it builds on, and shows you what they change. **You approve them yourself, in your own Terminal window.** Then it checks them and opens Excalidraw with **Dot grid** and **Isometric grid** in its menu.

Found another mod? Use that mod's own page: its request names that mod, so you get the feature you came for. Want only ModJolt? Use the [install-only request](docs/QUICKSTART.md#install-only).

Allow about an hour the first time, most of it ModJolt installing, building and checking Excalidraw in isolation, twice: once to verify the mods, once to prepare the copy you run. That is what we measured with the app on an external USB SSD (about 40 to 55 minutes); an internal disk is likely faster, but we have not measured it yet. Later starts take seconds. [Step-by-step first-time guide](docs/QUICKSTART.md).

**What this release is tested on:** a Mac with Apple silicon (macOS 27), Claude Code 2.1, Node.js 22 (with its Corepack), git with Apple's Command Line Tools, Google Chrome (the Excalidraw checks drive a real browser) and about 10 GB of free disk space. Node 25 and newer lack Corepack and are not supported. Intel Macs, Linux, Windows and other coding agents are not supported in this preview. During private early access you also need a GitHub account with access to the ModJolt repositories, and `gh` signed in with git access (`gh auth login`, answering Yes to "Authenticate Git", or `gh auth setup-git`). ModJolt itself is free; your AI agent may have its own subscription or usage costs.

> **Excalidraw 0.18.0 is affected by [GHSA-39h7-pwv7-rc3x](https://github.com/excalidraw/excalidraw/security/advisories/GHSA-39h7-pwv7-rc3x), fixed in 0.18.1.** Earlier links to these mods (commits `4b01d47` and `486f63e`) were made on 0.18.0 and are kept only so old links keep resolving: don't use them for new copies. The README inside the v0.3.0-rc.18 release still shows the old link: use this page, or the README of a newer release.

### Why not just ask your agent to edit the code?

Do: that's how every mod starts. The trouble comes later, when you want that change again on the next release, on another machine, or for a friend. An edit in a working copy is easy to lose and hard to hand over.

ModJolt keeps what your agent made as a mod: your request, the change, the exact app version it was made on, and checks that drive the real app. A change counts as working only when its check fails without it and passes with it. So it can be reapplied after an update, combined with other mods, shared as a link, and undone in one step. You still own the code, and you decide when to update or share. If the app already has a setting or plugin that does what you want, use that instead.

### Find mods

**Official demonstrations** (published by ModJolt; not made or endorsed by the Excalidraw project, and not a security review):

| Mod | What you get | Tested on |
|---|---|---|
| [Excalidraw dot grid](https://github.com/modjolt/excalidraw-dot-grid) | Dot-grid paper instead of grid lines, in Excalidraw's own menu | Excalidraw 0.18.1 |
| [Excalidraw isometric grid](https://github.com/modjolt/excalidraw-isometric-grid) | Isometric dot paper for technical sketches, built on the dot-grid mod | Excalidraw 0.18.1 |

Both grids are visual only: they don't change snapping or exports, and they are for your own local copy of Excalidraw, not excalidraw.com. The upstream proposal for the same idea is [excalidraw#9893](https://github.com/excalidraw/excalidraw/pull/9893); if Excalidraw ships it, use the built-in option.

**Community mods** are in their authors' own repositories. Browse public ones by topic: [all mods](https://github.com/search?q=topic%3Amodjolt-mod+is%3Apublic+fork%3Atrue&type=repositories) · [Excalidraw mods](https://github.com/search?q=topic%3Aexcalidraw-mod+is%3Apublic+fork%3Atrue&type=repositories). Or ask your agent: "find a ModJolt mod for &lt;app&gt; that &lt;does what you want&gt;". Topics are chosen by each author, so the list can be incomplete, lag behind, or include mods nobody has checked: read a mod's page before you use it, and never treat a search result as approved. Nothing found? Make it yourself (below), then share it.

ModJolt also comes with [reviewed examples](examples/NOTICE.md): Prettier (`<br>` instead of `<br />`, requested since 2018 in [prettier#5246](https://github.com/prettier/prettier/issues/5246)), fd (a config file for default options) and Gotify (delete old messages). Ask your agent: "add ModJolt's prettier-html-void-no-slash example".

### Remix it. Share it. Keep it working.

```text
Add my own idea on top of this mod: <your idea>. Keep the original mod as a pinned dependency, verify the new behavior separately, and prepare a GitHub-ready export for me to review.
```

```text
Update my customized app to the new release, keep my mods, and keep my current working version if they can't be verified.
```

```text
Share my mod with the community.
```

Your agent prepares a public repository under your own GitHub account (you need the GitHub CLI, signed in: `gh auth login`) and prepares the exact plan: the name, the visibility, the files, the topics, the licence note. You approve it in your own terminal (`modjolt approve --publish <mod>`), which shows every file that would be sent; nothing is sent before that, and any change needs a new yes. Then it publishes and gives you a link pinned to that exact version; its page has a copy-paste request for the next person and the topics that let others find it (`vibe-modding`, `modjolt-mod`). New repositories can take from minutes to a day to appear in GitHub search; the link works at once.

ModJolt refuses to publish anything that looks like a secret or a path on your machine, a mod built on a parent that others cannot fetch, or into a repository it did not create. Commits use your GitHub noreply address, not your email. Your mods live in your own repositories: there is no central registry, review queue or account. To make only a folder, without GitHub: ask for an export.

### Trust

This is an early-access preview, tested only on the setup above. ModJolt's checks and isolation are part of the product; they are not a security certification.

- **Someone else's mod is code. Nothing of it runs until you approve it, in your own Terminal.** Before that, ModJolt only downloads it and shows you what it changes. The approval covers exactly that content; any change to its code, checks, permissions or ModJolt's security policy asks again. ModJolt refuses approvals it can tell come from an agent, but a coding agent allowed to run any command as you could still work around that: keep your agent's permission prompts on.
- **After approval**, its checks, the dependency install and the build run in the macOS sandbox: your home folder, other projects and drives are closed, writes go only into the app copy, and there is no network, except the dependency download, which reaches package registries and runs no install scripts. If the sandbox is not available, nothing runs.
- **Once someone else's code has run in a project, ModJolt never trusts that project again by itself**, even after the mod is removed. The copy you actually run is built in its own sealed folder, which nothing that ran isolated can change.
- **The customised app then runs with your own rights**, like any program you install.
- "Verified" means the mod's own checks pass: not a security review, and not a run of the whole app's test suite.
- Undo restores code, not data the app stored. Use a test copy and disposable data for your first tries.

[Security model and limitations](SECURITY.md) · [Upgrade, roll back and uninstall](docs/UPGRADING.md)

### More

[How a mod is stored](spec/mod-format.md) · [Measured evidence and its limits](docs/EVIDENCE.md) · [The guide your agent reads](skill/SKILL.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

**What's the one feature you wish your favorite open-source app had?**

Independent project, not affiliated with or endorsed by the apps it modifies. Licensed under Apache-2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)); each mod's code change follows the licence of the app it changes. No account, no server, no telemetry; ModJolt never calls an AI model itself.
