# The features people keep asking open source for

We looked through 131 well-known open-source projects on GitHub for the feature requests with the most thumbs-up that are still open.

**The top 50 have 36,053 votes between them. 32 of them have been open for more than five years, 13 for more than ten.**

None of this is a complaint about maintainers. They owe nobody a feature, and often have good reasons: the cost of looking after it, the design, other priorities. The list shows something else: how often one person's must-have is not right for everyone. Those are the changes worth being able to make for yourself, and keep.

**Three of them now exist as mods, including number 1:** the [font and size of the VS Code interface](https://github.com/modjolt/vscode-ui-font), [tasks in `uv run`](https://github.com/modjolt/uv-tasks), and [colors in Mermaid's sequence diagrams](https://github.com/modjolt/mermaid-sequence-style).

![The VS Code window while settings.json changes the font and the size of the interface, and the code stays as it was](images/vscode-font-size.gif)

[The list](#the-top-50) · [The ones you can have today](#the-ones-you-can-have-today) · [How this was counted](#how-this-was-counted)

## Try some of them now

![Excalidraw with five added features: a spreadsheet pasted as a table, arrowhead sizes, corner sizes, dot paper and isometric paper](images/excalidraw-5-mods.gif)

Excalidraw with five added features, in one file. People asked for four of them: pasting a spreadsheet as a table, arrowhead size, corner radius and dot paper. The fifth is isometric paper.

**[Download excalidraw-5-mods.html](https://github.com/modjolt/modjolt/releases/download/most-wanted-demo-1/excalidraw-5-mods.html)** (8 MB) and open it. No installation, and it works offline. Your drawing stays in your browser.

It is an unofficial modified copy of Excalidraw 0.18.1, not made or endorsed by the Excalidraw team. [How the file is built](demo-source/README.md), with its SHA-256.

### Mermaid, with colors in sequence diagrams

![Typing in the diagram text on the left; on the right arrows, participants and notes get colors, text turns bold, a link appears and a worker is created later inside its box](images/mermaid-sequence-style.gif)

Four requests answered together: [colors](https://github.com/mermaid-js/mermaid/issues/523), [links](https://github.com/mermaid-js/mermaid/issues/1279), [bold text](https://github.com/mermaid-js/mermaid/issues/1844) and [participants created later inside a box](https://github.com/mermaid-js/mermaid/issues/5023).

**[Download mermaid-sequence-style.html](https://github.com/modjolt/mermaid-sequence-style/releases/latest/download/mermaid-sequence-style.html)** (6 MB) and open it. Write a diagram, save it as SVG or PNG. It is an unofficial modified copy of Mermaid 12.4.1, not made or endorsed by the Mermaid project. GitHub's own diagrams do not know this syntax, so there you use the saved picture.

### Prettier, keeping your line breaks

![The same code through Prettier and through the changed copy: method chains, destructuring, void tags and an ignored range stay as they were written](images/prettier-keep-my-code.gif)

Four requests answered together: [void tags without a slash](https://github.com/prettier/prettier/issues/5246) (410 votes), [ignore a range of lines](https://github.com/prettier/prettier/issues/5287) (363), [keep method chains on several lines](https://github.com/prettier/prettier/issues/7884) (339) and [keep destructuring on several lines](https://github.com/prettier/prettier/issues/2550) (288).

**[Download prettier-keep-my-code.html](https://github.com/modjolt/prettier-keep-my-code/releases/latest/download/prettier-keep-my-code.html)** (4 MB), open it and paste your own code. To use it in a project, [add it with one command](https://github.com/modjolt/prettier-keep-my-code#readme). It is an unofficial modified copy of Prettier 3.10.3, not made or endorsed by the Prettier project.

### Swagger UI, with an example for every variant

![The original Swagger UI shows one example for a payment. With the change, an Examples menu switches between Card, BankTransfer and GiftCard](images/swagger-ui-variant-examples.gif)

Five requests answered together: [an example for every `oneOf` and `anyOf` variant](https://github.com/swagger-api/swagger-ui/issues/3803), [the OAuth scopes of each operation](https://github.com/swagger-api/swagger-ui/issues/5062), [links to schemas](https://github.com/swagger-api/swagger-ui/issues/1369), [padlocks that show the real state](https://github.com/swagger-api/swagger-ui/issues/4402) and [parameter examples as placeholders](https://github.com/swagger-api/swagger-ui/issues/5776).

**[Download swagger-ui-edition.html](https://github.com/modjolt/swagger-ui-variant-examples/releases/latest/download/swagger-ui-edition.html)** (4 MB), open it, and open your own OpenAPI file in it. The file stays on your computer. It is an unofficial modified copy of Swagger UI 5.36.0, not made or endorsed by the Swagger UI project or SmartBear.

## The ones you can have today

Each of these requests is still open in its project. Each has a working mod: the change, checks that fail without it and pass with it, and the exact version it was made for. The first three are from the top 50. The others have fewer votes: we started with changes small enough to do well.

| Votes | App | Feature | Open for | Mod |
|--:|---|---|--:|---|
| 3,817 | VS Code | [Font and size of the interface](https://github.com/microsoft/vscode/issues/519) | 11.1 years | [vscode-ui-font](https://github.com/modjolt/vscode-ui-font) |
| 724 | uv | [Use uv run as a task runner](https://github.com/astral-sh/uv/issues/5903) | 2.4 years | [uv-tasks](https://github.com/modjolt/uv-tasks) |
| 475 | Mermaid | [Style parts of a sequence diagram](https://github.com/mermaid-js/mermaid/issues/523) | 9.7 years | [mermaid-sequence-style](https://github.com/modjolt/mermaid-sequence-style) |
| 391 | Swagger UI | [An example for every variant](https://github.com/swagger-api/swagger-ui/issues/3803) | 9.2 years | [swagger-ui-variant-examples](https://github.com/modjolt/swagger-ui-variant-examples) |
| 295 | nvm | [Use .node-version](https://github.com/nvm-sh/nvm/issues/794) | 11.4 years | [nvm-node-version-file](https://github.com/modjolt/nvm-node-version-file) |
| 261 | Excalidraw | [Paste a spreadsheet as a table](https://github.com/excalidraw/excalidraw/issues/4847) | 4.8 years | [excalidraw-paste-table](https://github.com/modjolt/excalidraw-paste-table) |
| 100 | pyenv | [Python version from pyproject.toml](https://github.com/pyenv/pyenv/issues/1233) | 8.1 years | [pyenv-pyproject](https://github.com/modjolt/pyenv-pyproject) |
| 98 | Swagger UI | [Show the OAuth scopes of each operation](https://github.com/swagger-api/swagger-ui/issues/5062) | 8.0 years | [swagger-ui-oauth-scopes](https://github.com/modjolt/swagger-ui-oauth-scopes) |
| 85 | Uptime Kuma | [Ping charts on status pages](https://github.com/louislam/uptime-kuma/issues/637) | 5.2 years | [uptime-kuma-status-ping-chart](https://github.com/modjolt/uptime-kuma-status-ping-chart) |
| 83 | Excalidraw | [Dot grid](https://github.com/excalidraw/excalidraw/issues/6773) | 3.4 years | [excalidraw-dot-grid](https://github.com/modjolt/excalidraw-dot-grid) |
| 77 | Mermaid | [Links in sequence diagrams](https://github.com/mermaid-js/mermaid/issues/1279) | 6.8 years | [mermaid-sequence-style](https://github.com/modjolt/mermaid-sequence-style) |
| 67 | Swagger UI | [Link to a schema](https://github.com/swagger-api/swagger-ui/issues/1369) | 11.5 years | [swagger-ui-model-links](https://github.com/modjolt/swagger-ui-model-links) |
| 64 | Swagger UI | [Padlocks that show the real state](https://github.com/swagger-api/swagger-ui/issues/4402) | 8.7 years | [swagger-ui-lock-icon](https://github.com/modjolt/swagger-ui-lock-icon) |
| 59 | Mermaid | [Create a participant inside a box](https://github.com/mermaid-js/mermaid/issues/5023) | 3.1 years | [mermaid-sequence-style](https://github.com/modjolt/mermaid-sequence-style) |
| 59 | Swagger UI | [Examples as placeholders](https://github.com/swagger-api/swagger-ui/issues/5776) | 6.9 years | [swagger-ui-example-placeholders](https://github.com/modjolt/swagger-ui-example-placeholders) |
| 51 | Mermaid | [NOT NULL in ER diagrams](https://github.com/mermaid-js/mermaid/issues/4429) | 3.6 years | [mermaid-er-not-null](https://github.com/modjolt/mermaid-er-not-null) |
| 48 | Mermaid | [Bold text in sequence diagrams](https://github.com/mermaid-js/mermaid/issues/1844) | 5.9 years | [mermaid-sequence-style](https://github.com/modjolt/mermaid-sequence-style) |
| 40 | fd | [A config file](https://github.com/sharkdp/fd/issues/362) | 8.1 years | [fd-config-file](https://github.com/modjolt/fd-config-file) |
| 36 | commitizen | [Run the pre-commit hook first](https://github.com/commitizen/cz-cli/issues/604) | 7.9 years | [cz-cli-hook-first](https://github.com/modjolt/cz-cli-hook-first) |
| 27 | Excalidraw | [Corner radius](https://github.com/excalidraw/excalidraw/issues/3600) | 5.6 years | [excalidraw-corner-radius](https://github.com/modjolt/excalidraw-corner-radius) |
| 27 | npm-check-updates | [Changelog links](https://github.com/raineorshine/npm-check-updates/issues/570) | 7.4 years | [npm-check-updates-changelog-links](https://github.com/modjolt/npm-check-updates-changelog-links) |
| 25 | reveal.js | [One background for every slide](https://github.com/hakimel/reveal.js/issues/1227) | 11.6 years | [revealjs-default-background](https://github.com/modjolt/revealjs-default-background) |
| 24 | CyberChef | [Zstd](https://github.com/gchq/CyberChef/issues/1470) | 4.1 years | [cyberchef-zstd](https://github.com/modjolt/cyberchef-zstd) |
| 23 | Docusaurus | [Wrap code blocks by default](https://github.com/meta/docusaurus/issues/7875) | 4.4 years | [docusaurus-code-wrap-default](https://github.com/modjolt/docusaurus-code-wrap-default) |
| 21 | Excalidraw | [Arrowhead size](https://github.com/excalidraw/excalidraw/issues/6712) | 3.5 years | [excalidraw-arrowhead-size](https://github.com/modjolt/excalidraw-arrowhead-size) |

Prettier and Swagger UI were not among the 131 projects we counted, so their requests are not in the top 50 below, though the biggest ones have enough votes for it.

Where each one runs, and what was checked, is on its page. The nvm one needs one extra command with ModJolt 0.4.0-rc.6; the install request on its page includes it. The [full catalog](../CATALOG.md) has more.

The VS Code request already has an answer outside VS Code: [VSCodium](https://github.com/VSCodium/vscodium), a ready-made build, has experimental font settings of its own. The VS Code and uv mods were both installed from their public links with ModJolt, on one Mac, ours. Both pages also have the plain patch commands.

To install one, open its page and paste the request you find there into Claude Code.

## Make the one you are waiting for

Pick a feature from [the list](#the-top-50), or one of your own. You need [Claude Code](https://claude.com/claude-code) and Node.js 20, 22 or 24, on an Apple silicon Mac or on Linux. Install ModJolt once:

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

Then paste this, with your app and the link to the request:

```text
Use ModJolt to add <the feature> to a fresh local copy of <the app>. The request is <link>.
First tell me if a setting, a plugin or a newer release already does it.
Write the checks first, keep it as a mod, then show me the working app.
```

Some of these are big: VS Code takes about 5 GB on disk, Zed means a long build, and an agent may not manage it. Small, clear features in web apps and command-line tools work best. If yours works, [share it](../../README.md#share-a-mod): it stays under your name, in your own repository.

**Is the one you want missing?** [Tell us which](https://github.com/modjolt/modjolt/issues/new?template=mod-idea.yml), with a link to the request.

## The top 50

Votes are thumbs-up on the first post, on 2026-12-16.

| # | Votes | App | What people want | Open for | Linked PR open |
|--:|--:|---|---|--:|:-:|
| 1 | 3,817 | VS Code | [Change the font of the interface](https://github.com/microsoft/vscode/issues/519) ([mod](https://github.com/modjolt/vscode-ui-font)) | 11.1 years | yes |
| 2 | 1,940 | VS Code | [Remap mouse shortcuts](https://github.com/microsoft/vscode/issues/3130) | 10.8 years |  |
| 3 | 1,796 | Metabase | [Join tables across databases](https://github.com/metabase/metabase/issues/3953) | 10.0 years |  |
| 4 | 1,378 | VS Code | [Let a settings file extend another](https://github.com/microsoft/vscode/issues/15909) | 10.1 years |  |
| 5 | 1,238 | Warp | [Use local language models](https://github.com/warpdotdev/warp/issues/4339) | 2.8 years |  |
| 6 | 1,229 | VS Code | [Record and replay macros](https://github.com/microsoft/vscode/issues/4490) | 10.7 years |  |
| 7 | 1,220 | Metabase | [Elasticsearch as a data source](https://github.com/metabase/metabase/issues/1300) | 11.2 years |  |
| 8 | 1,152 | VS Code | [Settings per operating system](https://github.com/microsoft/vscode/issues/5595) | 10.7 years | yes |
| 9 | 1,052 | VS Code | [Formatted text in error messages](https://github.com/microsoft/vscode/issues/54272) | 8.4 years | yes |
| 10 | 1,050 | VS Code | [Personal, uncommitted workspace settings](https://github.com/microsoft/vscode/issues/40233) | 9.0 years | yes |
| 11 | 949 | VS Code | [Several workspaces in one window](https://github.com/microsoft/vscode/issues/43188) | 8.9 years |  |
| 12 | 929 | Zed | [Smooth scrolling](https://github.com/zed-industries/zed/issues/4355) | 3.1 years | yes |
| 13 | 904 | Zed | [Built-in test runner](https://github.com/zed-industries/zed/issues/5242) | 4.3 years |  |
| 14 | 876 | Metabase | [REST APIs as a data source](https://github.com/metabase/metabase/issues/4831) | 9.7 years |  |
| 15 | 851 | Mastodon | [Turn off replies to a post](https://github.com/mastodon/mastodon/issues/8565) | 8.3 years |  |
| 16 | 757 | Metabase | [Show table values as % of the total](https://github.com/metabase/metabase/issues/2120) | 10.8 years |  |
| 17 | 724 | uv | [Use uv run as a task runner](https://github.com/astral-sh/uv/issues/5903) ([mod](https://github.com/modjolt/uv-tasks)) | 2.4 years |  |
| 18 | 705 | Mastodon | [Fetch older posts of a newly followed account](https://github.com/mastodon/mastodon/issues/34) | 10.3 years | yes |
| 19 | 590 | Zed | [Jujutsu (jj) support](https://github.com/zed-industries/zed/issues/21538) | 2.0 years |  |
| 20 | 587 | Mastodon | [Follow another server's local timeline](https://github.com/mastodon/mastodon/issues/6942) | 8.7 years |  |
| 21 | 550 | Alacritty | [Images with Sixel](https://github.com/alacritty/alacritty/issues/910) | 9.1 years |  |
| 22 | 542 | uv | [Upgrade versions in pyproject.toml](https://github.com/astral-sh/uv/issues/6794) | 2.3 years | yes |
| 23 | 525 | Ghostty | [tmux control mode](https://github.com/ghostty-org/ghostty/issues/1935) | 2.4 years |  |
| 24 | 494 | Zed | [Web views in extensions](https://github.com/zed-industries/zed/issues/21208) | 2.1 years |  |
| 25 | 492 | Helix | [Code folding](https://github.com/helix-editor/helix/issues/1840) | 4.7 years |  |
| 26 | 480 | Zed | [Extra editor windows for a second monitor](https://github.com/zed-industries/zed/issues/9662) | 2.7 years |  |
| 27 | 479 | Warp | [Warp inside VS Code](https://github.com/warpdotdev/warp/issues/257) | 5.2 years |  |
| 28 | 479 | Mastodon | [Move posts to a new account](https://github.com/mastodon/mastodon/issues/12423) | 7.1 years |  |
| 29 | 475 | Mermaid | [Style parts of a sequence diagram](https://github.com/mermaid-js/mermaid/issues/523) ([mod](https://github.com/modjolt/mermaid-sequence-style)) | 9.7 years | yes |
| 30 | 456 | Mastodon | [Schedule posts from the web interface](https://github.com/mastodon/mastodon/issues/10088) | 7.8 years |  |
| 31 | 434 | Mastodon | [Control how long repeated boosts stay grouped](https://github.com/mastodon/mastodon/issues/18693) | 4.5 years |  |
| 32 | 423 | Metabase | [DynamoDB as a data source](https://github.com/metabase/metabase/issues/3368) | 10.2 years |  |
| 33 | 419 | uv | [A command to enter the virtual environment](https://github.com/astral-sh/uv/issues/1910) | 2.8 years |  |
| 34 | 418 | Uptime Kuma | [Run checks from other machines](https://github.com/louislam/uptime-kuma/issues/84) | 5.4 years |  |
| 35 | 403 | Zed | [Jump to any text, like flash.nvim](https://github.com/zed-industries/zed/issues/14801) | 2.4 years | yes |
| 36 | 373 | Warp | [Use the shell's own tab completion](https://github.com/warpdotdev/warp/issues/1811) | 4.3 years |  |
| 37 | 364 | Mermaid | [Component diagrams](https://github.com/mermaid-js/mermaid/issues/1462) | 6.5 years | yes |
| 38 | 363 | Metabase | [InfluxDB as a data source](https://github.com/metabase/metabase/issues/2561) | 10.6 years |  |
| 39 | 362 | Nextcloud | [Choose between the app menu and plain links](https://github.com/nextcloud/server/issues/61274) | 0.5 years | yes |
| 40 | 360 | Zed | [Open .code-workspace files](https://github.com/zed-industries/zed/issues/9459) | 2.7 years | yes |
| 41 | 358 | Helix | [Reload a file changed on disk](https://github.com/helix-editor/helix/issues/1125) | 5.1 years |  |
| 42 | 357 | Metabase | [Subtotals in tables](https://github.com/metabase/metabase/issues/3218) | 10.3 years |  |
| 43 | 351 | Ruff | [One command to lint and format](https://github.com/astral-sh/ruff/issues/8232) | 3.1 years |  |
| 44 | 348 | Uptime Kuma | [More than one user](https://github.com/louislam/uptime-kuma/issues/128) | 5.4 years | yes |
| 45 | 340 | PowerToys | [Separate virtual desktops per monitor](https://github.com/microsoft/PowerToys/issues/58) | 7.6 years |  |
| 46 | 339 | PowerToys | [Maximise a window inside a zone](https://github.com/microsoft/PowerToys/issues/279) | 7.3 years |  |
| 47 | 336 | restic | [Pull backups from remote servers](https://github.com/restic/restic/issues/299) | 11.3 years |  |
| 48 | 331 | uv | [A python command after uv python install](https://github.com/astral-sh/uv/issues/6265) | 2.3 years |  |
| 49 | 330 | Mermaid | [Network topology diagrams](https://github.com/mermaid-js/mermaid/issues/1227) | 6.9 years |  |
| 50 | 328 | Mastodon | [Put hashtags in lists](https://github.com/mastodon/mastodon/issues/7692) | 8.5 years |  |

"Linked PR open" means GitHub shows an open pull request that would close the request. There may be others.

## How this was counted

- **Projects:** 131, picked by hand: popular apps and developer tools. It is not all of GitHub, and a project we left out may belong here. Eight returned nothing.
- **Votes:** thumbs-up reactions on GitHub issues, read on 2026-12-16. One person can vote on many requests, so this is not a number of people. Votes in GitHub Discussions, forums and other trackers are not counted, so projects that collect requests there are missing.
- **Open:** the issue was open on that day. Some have extensions, outside tools or workarounds that help; follow the link before you assume nothing exists.
- **Left out by hand:** requests that are closed, partly shipped or possible in another way, locked conversations, bundles of many requests, and things that are not one feature. These are the ones with enough votes to have been in the list:

<details><summary>22 requests left out, and why</summary>

- [microsoft/vscode#13953](https://github.com/microsoft/vscode/issues/13953): an experimental setting covers part of it
- [microsoft/vscode#114851](https://github.com/microsoft/vscode/issues/114851): extensions do it
- [microsoft/vscode#70764](https://github.com/microsoft/vscode/issues/70764): a platform, partly covered by vscode.dev
- [microsoft/vscode#176269](https://github.com/microsoft/vscode/issues/176269): a policy, not a feature
- [microsoft/PowerToys#25595](https://github.com/microsoft/PowerToys/issues/25595): marked unfixable in its title
- [alacritty/alacritty#50](https://github.com/alacritty/alacritty/issues/50): conversation locked
- [immich-app/immich#12614](https://github.com/immich-app/immich/issues/12614): conversation locked, shipping in 3.3
- [photoprism/photoprism#98](https://github.com/photoprism/photoprism/issues/98): conversation locked, partly shipped
- [louislam/uptime-kuma#118](https://github.com/louislam/uptime-kuma/issues/118): partly shipped
- [astral-sh/uv#1419](https://github.com/astral-sh/uv/issues/1419): covered for projects
- [metabase/metabase#3188](https://github.com/metabase/metabase/issues/3188): possible since v62 with custom visualizations
- [metabase/metabase#4334](https://github.com/metabase/metabase/issues/4334): possible since v62 with custom visualizations
- [metabase/metabase#6449](https://github.com/metabase/metabase/issues/6449): possible since v57 with snippet parameters
- [metabase/metabase#4564](https://github.com/metabase/metabase/issues/4564): a bundle of many requests
- [metabase/metabase#13581](https://github.com/metabase/metabase/issues/13581): packaging
- [zed-industries/zed#4930](https://github.com/zed-industries/zed/issues/4930): partly shipped
- [zed-industries/zed#7808](https://github.com/zed-industries/zed/issues/7808): a bundle of many requests
- [zed-industries/zed#12589](https://github.com/zed-industries/zed/issues/12589): partly shipped
- [grafana/grafana#8408](https://github.com/grafana/grafana/issues/8408): partly shipped (section variables)
- [docker/for-mac#77](https://github.com/docker/for-mac/issues/77): not open source
- [cli/cli#326](https://github.com/cli/cli/issues/326): being shipped now
- [neovim/neovim#39006](https://github.com/neovim/neovim/issues/39006): internal work

</details>

Something wrong or out of date? [Open an issue](https://github.com/modjolt/modjolt/issues/new?template=bug.md) and we will correct it.

If the list was useful, a star on [modjolt/modjolt](https://github.com/modjolt/modjolt) helps other people find it.

<sub>ModJolt is independent and not affiliated with or endorsed by any project named here. Names belong to their owners.</sub>
