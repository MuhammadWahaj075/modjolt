<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/wordmark-dark.svg">
  <img src="docs/brand/wordmark-light.svg" alt="ModJolt" width="240">
</picture>

# Don't rebuild it. Make it yours.

**Your favorite open-source apps, with the features you always wanted.** Turn the features you wish existed into reusable mods, using the AI coding agent you already use.

| Excalidraw as it ships | With the dot-grid mod | With the isometric mod built on top |
|---|---|---|
| ![Excalidraw's standard grid lines](docs/images/excalidraw-grid-lines.png) | ![Excalidraw with a dot grid](docs/images/excalidraw-square-dots.png) | ![Excalidraw with an isometric dot grid](docs/images/excalidraw-isometric-dots.png) |

*Real Excalidraw 0.18.0 with the two official demonstration mods below. Their authors, "Frankie" and "Hana", are simulated personas.*

**Your AI agent writes the change. ModJolt makes it reusable.**

- **Create:** ask for the feature you want, in your own words. ModJolt keeps it as a *mod*: your request, the code change, and a check that proves it works.
- **Remix:** combine mods, or build your idea on top of someone else's.
- **Keep:** carry your mods to the app's next release; they are checked again, and your working version stays if they can't be verified.
- **Share:** send someone a GitHub link to the mod you made. Nothing is published unless you publish it.

No ModJolt account, hosted service or separate model API key. You don't need an existing mod or a community to start: your own feature is a mod too.

### Try it

Copy this into **Claude Code** on your Mac:

```text
Install ModJolt from its official release https://github.com/modjolt/modjolt/releases/tag/v0.3.0-rc.18 (check its published SHA-256). Then give me Excalidraw with this isometric grid mod: https://github.com/modjolt/excalidraw-isometric-grid/tree/486f63e739c993df6a02d83ce80ef9cf7c4d5768/iso-dot-grid. Use a fresh copy, let me approve any third-party code myself, and show me the working app.
```

Your agent installs ModJolt, downloads Excalidraw into a new folder, fetches the mod and the dot-grid mod it builds on, and shows you what they change. **You approve them yourself, in your own Terminal window.** Then it checks them and opens Excalidraw with **Dot grid** and **Isometric grid** in its menu.

Allow 10 to 15 minutes the first time, most of it downloading and building Excalidraw. [Step-by-step first-time guide](docs/QUICKSTART.md).

**What this release is tested on:** a Mac with Apple silicon (macOS 27), Claude Code 2.1, Node.js 22 (with its Corepack), git with Apple's Command Line Tools, Google Chrome (the Excalidraw checks drive a real browser) and about 5 GB of free disk space. Node 20 and 24 should work but were not tested for this release; Node 25 and newer lack Corepack and are not supported. Intel Macs, Linux, Windows and other coding agents are not supported in this preview. During private early access you also need a GitHub account with access to the ModJolt repositories and the `gh` command signed in to it. ModJolt itself is free; your AI agent may have its own subscription or usage costs.

### Why not just ask your agent to edit the code?

Do: that's how every mod starts. The trouble comes later, when you want that change again on the next release, on another machine, or for a friend. An edit in a working copy is easy to lose and hard to hand over.

ModJolt keeps what your agent made as a mod: your request, the change, the exact app version it was made on, and checks that drive the real app. A change counts as working only when its check fails without it and passes with it. So it can be reapplied after an update, combined with other mods, shared as a link, and undone in one step. You still own the code, and you decide when to update or share. If the app already has a setting or plugin that does what you want, use that instead.

### Official demonstration mods

| Mod | What you get |
|---|---|
| [Excalidraw dot grid](https://github.com/modjolt/excalidraw-dot-grid) | Dot-grid paper instead of grid lines, in Excalidraw's own menu |
| [Excalidraw isometric grid](https://github.com/modjolt/excalidraw-isometric-grid) | Isometric dot paper for technical sketches, built on the dot-grid mod |

ModJolt also comes with [reviewed examples](examples/NOTICE.md): Prettier (`<br>` instead of `<br />`, requested since 2018 in [prettier#5246](https://github.com/prettier/prettier/issues/5246)), fd (a config file for default options) and Gotify (delete old messages). Ask your agent: "add ModJolt's prettier-html-void-no-slash example".

### Remix it. Share it. Keep it working.

```text
Add my own idea on top of this mod: <your idea>. Keep the original mod as a pinned dependency, verify the new behavior separately, and prepare a GitHub-ready export for me to review.
```

```text
Update my customized app to the new release, keep my mods, and keep my current working version if they can't be verified.
```

An export is a folder ready for your own GitHub repository, with the mod's checks, evidence, credits, licence notes and a copy-paste request for the next person. It refuses to include anything that looks like a secret or a path on your machine. Your mods live in your own repositories: there is no central registry, review queue or account.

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
