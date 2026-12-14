<!-- ModJolt public landing page, built around one Claude Code journey: brand and what ModJolt does; install once (the plugin); then just ask (use an existing mod, with the VERIFIED_INSTALL pyenv request verified on macOS 2026-12-13, or make your own); the FEATURED_MODS gallery; use, combine, share, maintain; the CATALOG; early access (what is and isn't verified); trust; docs. FEATURED_MODS and CATALOG are generated from the catalog (render-catalog.py). Install text names no version or hash: the plugin is pinned to the release by its marketplace (scripts/check-release-docs.mjs enforces this); the CLI-only install lives in docs/QUICKSTART.md#install-only. Do not put a browser-check mod in VERIFIED_INSTALL until a Mac can finish it. docs/brand images are made by positioning.py from real verification screenshots. -->
<p align="center">
  <img src="docs/brand/landing/launch-hero.png" alt="ModJolt: Make the feature. Keep the change. Real examples: Excalidraw adjustable arrowheads (Mac requires Linux VM), npm-check-updates changelog links, and Uptime Kuma ping charts (Linux only)." width="100%">
</p>

**Game modding, but for the open-source apps you use every day.**

Claude Code writes the change. ModJolt turns it into a reusable mod with behavior checks and version pins, so you can install, combine, share and maintain your customizations.

[Use a mod](#try-it) · [Create your own](#make-your-own) · [Share a mod](#share-your-mod) · [Explore the catalog](#the-catalog)

Open source · Local-first · No ModJolt account · [Platforms](docs/PLATFORMS.md) · [Security](SECURITY.md)

**Early access.** Help us test the real-world Claude Code experience. [See what has been verified](#early-access) · [Tell us what works or breaks](#tried-it-tell-us-two-minutes-optional).

<a name="before-you-start"></a><a name="claude-code-plugin"></a>

## Install once in Claude Code

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

<sub>On a narrow screen the line may be cut off: use the copy button, or type <code>/plugin install modjolt</code> then <code>--marketplace modjolt/modjolt</code> on the same line.</sub>

One plugin brings ModJolt's skill and its `modjolt` command, pinned to the current release. You need Node.js 20, 22 or 24 (Node 25 and newer are not supported; this release was tested on Node.js 22) and git; if Node.js is missing or too old, Claude tells you what to install. There is no ModJolt account. On Linux you also need bubblewrap ([PLATFORMS](docs/PLATFORMS.md)).

## Then just ask

<a name="try-a-mod"></a><a name="try-a-mod-today"></a><a name="try-it"></a>

### Use an existing mod

Describe what you want, for example "find a ModJolt mod for &lt;app&gt; that &lt;does what you want&gt;". Claude finds published mods and imports the pinned one, then shows you what it changes, and **you approve it yourself, in your own Terminal window**. Every mod's page also has its own copy-paste request, pinned to that exact mod.

The one to start with on a Mac adds an opt-in to [pyenv](https://github.com/pyenv/pyenv). No browser and no build. Paste:

<!-- VERIFIED_INSTALL:BEGIN -->
```text
Give me pyenv/pyenv with this exact mod: https://github.com/modjolt/pyenv-pyproject/tree/686e582a12feda02aa734bc4a311f36f35c1ca6c/pyproject and nothing else. Use ModJolt from the Claude Code plugin. Use a fresh copy of the pyenv version the mod names. Show me what the mod changes and stop for my own approval before any third-party code runs. Then show me it working.
```

Claude downloads pyenv v2.9.0 into a new folder, fetches this mod, and shows you what it changes. **You approve it yourself, in your own Terminal window.** Nothing in the mod runs before that. Then the checks run. With `PYENV_PYPROJECT=1`, `pyenv version` names the Python it picked from `pyproject.toml`. Without that variable, pyenv behaves as it does today. `.python-version` still wins.
<!-- VERIFIED_INSTALL:END -->

<a name="what-would-you-change"></a><a name="make-your-own"></a><a name="create-your-own"></a>

### Make your own

You don't need an existing mod or anyone's permission. Describe the change in your own words:

```text
Use ModJolt to add <my feature> to a fresh local copy of <my open-source app>.
Keep it as a reusable mod with behavior checks, let me approve anything third-party before it runs,
then verify the feature and show me the working app.
```

Claude makes the change and the checks for it, and ModJolt verifies it: a check counts only when it **fails without the change and passes with it**. Time depends mostly on the app being installed and built; a large web app like Excalidraw took about an hour the first time ([evidence](docs/EVIDENCE.md)). If the app already has a setting or plugin that does what you want, use that instead.

<a name="share-your-mod"></a>

### Share a mod

Made a customization you want others to use? Ask Claude:

```text
Use ModJolt to prepare this mod for sharing. Show me the publication plan and stop for my own approval.
```

Keep it as a local export, or publish it under your own GitHub account after reviewing the exact content. Other people can discover public mods and import a pinned version. Community mods are independent, not endorsed by ModJolt. A real community publication through ModJolt is still an early-access test journey.

**Your feature. Your repository. Your choice to share.**

<a name="explore-the-mods"></a><a name="real-requests-working-solutions"></a>

## Real requests. Working solutions.

People asked these apps for these features, often for years. Each mod below adds one to **your own local copy** of the app, and each picture is a real screenshot from the mod's verification run. These are official mods, built by the ModJolt project; community mods are [listed separately](#the-catalog).

Where a caption says **Linux VM**, the app runs in ModJolt's Linux VM, not as a native Mac app. A mod that does not run on a Mac is in the Linux row, marked **Not a Mac install**, and every mod is in the catalog below.

<!-- FEATURED_MODS:BEGIN -->
**On a Mac.** Native first, then inside ModJolt's Linux VM.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/json-server-delay"><img src="docs/catalog/cards/delay.jpg" alt="Screenshot: json-server with the delay mod. Test your front end against a slow API." width="100%"></a><br>
      <strong>json-server</strong><br>
      v1 dropped --delay, so a slow API meant throttling the whole browser. Now one flag delays just the mock API.<br>
      <a href="https://github.com/modjolt/json-server-delay"><strong>Get the mod →</strong></a><br>
      <sub>v1.0.0-beta.15 · Runs on macOS · Linux: runs, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/typicode/json-server/issues/1545">json-server#1545</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/npm-check-updates-changelog-links"><img src="docs/catalog/cards/changelog-links.jpg" alt="Screenshot: npm-check-updates with the changelog-links mod. Changelog links for upgrades." width="100%"></a><br>
      <strong>npm-check-updates</strong><br>
      No way to see what changed. Now each upgrade links to its changelog or release notes.<br>
      <a href="https://github.com/modjolt/npm-check-updates-changelog-links"><strong>Get the mod →</strong></a><br>
      <sub>v23.1.1 · Runs on macOS · Linux: runs, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/raineorshine/npm-check-updates/issues/570">npm-check-updates#570</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-arrowhead-size"><img src="docs/catalog/cards/arrowhead-size.jpg" alt="Screenshot: Excalidraw with the arrowhead-size mod. Make arrowheads smaller or larger, per arrow." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      Small / Medium / Large arrowheads per arrow, from the properties panel; Medium is stock; saved in the drawing.<br>
      <a href="https://github.com/modjolt/excalidraw-arrowhead-size"><strong>Get the mod →</strong></a><br>
      <sub>v0.18.1 · On a Mac: inside ModJolt's Linux VM, not a native app · Linux: runs, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/excalidraw/excalidraw/issues/6712">excalidraw#6712</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/cryptii-base58"><img src="docs/catalog/cards/base58.jpg" alt="Screenshot: cryptii with the base58 mod. Base58 and Base58Check." width="100%"></a><br>
      <strong>cryptii</strong><br>
      No Base58 brick. Now encode and decode Base58 (Bitcoin, Flickr, Ripple) with optional Base58Check.<br>
      <a href="https://github.com/modjolt/cryptii-base58"><strong>Get the mod →</strong></a><br>
      <sub>v4.0.11 · On a Mac: inside ModJolt's Linux VM, not a native app · Linux: runs, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/cryptii/cryptii/issues/96">cryptii#96</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/homer-collapsible-groups"><img src="docs/catalog/cards/collapsible-groups.jpg" alt="Screenshot: Homer with the collapsible-groups mod. Collapse the dashboard groups you don't need." width="100%"></a><br>
      <strong>Homer</strong><br>
      Too many groups on one dashboard. Now a click on a title folds it away.<br>
      <a href="https://github.com/modjolt/homer-collapsible-groups"><strong>Get the mod →</strong></a><br>
      <sub>v26.12.1 · On a Mac: inside ModJolt's Linux VM, not a native app · Linux: runs, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/homer-dashboard/homer/issues/161">homer#161</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-corner-radius"><img src="docs/catalog/cards/corner-roundness.jpg" alt="Screenshot: Excalidraw with the corner-roundness mod. Choose how round each rectangle's corners are." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      Small, medium or large corner radius for round rectangles, per rectangle.<br>
      <a href="https://github.com/modjolt/excalidraw-corner-radius"><strong>Get the mod →</strong></a><br>
      <sub>v0.18.1 · On a Mac: inside ModJolt's Linux VM, not a native app · Linux: runs, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/excalidraw/excalidraw/issues/3600">excalidraw#3600</a></sub>
    </td>
  </tr>
</table>

**On Linux. Not a Mac install.**

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/uptime-kuma-status-ping-chart"><img src="docs/catalog/cards/status-ping-chart.jpg" alt="Screenshot: Uptime Kuma with the status-ping-chart mod. Ping charts on your status page." width="100%"></a><br>
      <strong>Uptime Kuma</strong><br>
      A status page shows up or down, not slow. Now visitors can open each monitor's response-time chart.<br>
      <a href="https://github.com/modjolt/uptime-kuma-status-ping-chart"><strong>Get the mod →</strong></a><br>
      <sub>2.5.13 · Not a Mac install · Runs on Linux, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/louislam/uptime-kuma/issues/637">uptime-kuma#637</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/cyberchef-brotli"><img src="docs/catalog/cards/brotli.jpg" alt="Screenshot: CyberChef with the brotli mod. Compress and decompress Brotli in the browser." width="100%"></a><br>
      <strong>CyberChef</strong><br>
      CyberChef had no Brotli operations. Now it decompresses and compresses Brotli.<br>
      <a href="https://github.com/modjolt/cyberchef-brotli"><strong>Get the mod →</strong></a><br>
      <sub>v11.7.0 · Not a Mac install · Runs on Linux, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/gchq/CyberChef/issues/914">CyberChef#914</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/graphql-voyager-export-image"><img src="docs/catalog/cards/export-image.jpg" alt="Screenshot: GraphQL Voyager with the export-image mod. Export the graph as SVG or hi-res PNG." width="100%"></a><br>
      <strong>GraphQL Voyager</strong><br>
      Saving the graph meant digging the SVG out of DevTools. Now an Export button downloads SVG or PNG at 1x/2x/4x.<br>
      <a href="https://github.com/modjolt/graphql-voyager-export-image"><strong>Get the mod →</strong></a><br>
      <sub>v2.1.0 · Not a Mac install · Runs on Linux, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/APIs-guru/graphql-voyager/issues/62">graphql-voyager#62</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/cyberchef-svg-render"><img src="docs/catalog/cards/svg.jpg" alt="Screenshot: CyberChef with the svg mod. Render Image shows SVG, safely." width="100%"></a><br>
      <strong>CyberChef</strong><br>
      Render Image refused SVG. Now it shows it as a plain image (no scripts run), on an optional checkerboard.<br>
      <a href="https://github.com/modjolt/cyberchef-svg-render"><strong>Get the mod →</strong></a><br>
      <sub>v11.7.0 · Not a Mac install · Runs on Linux, checked in a Debian VM, not hardware · asked for in <a href="https://github.com/gchq/CyberChef/issues/1393">CyberChef#1393</a></sub>
    </td>
  </tr>
</table>

*Real screenshots of each mod running in its app, taken during the mod's verification run.*

**[See all 34 mods for 25 apps ↓](#the-catalog)**
<!-- FEATURED_MODS:END -->

<a name="keep-it"></a><a name="ai-made-software-easy-to-change-keeping-those-changes-is-the-hard-part"></a>

## Use, combine, share, maintain

- **Apply several mods** to one app, or build your own on top of someone else's, kept as a pinned dependency ([mod format](spec/mod-format.md)).
- **Export or publish** a mod: ask *"Share my mod with the community."* Claude prepares a repository under your own GitHub account, and nothing is sent until you approve it in your own terminal; for just a folder, ask for an export ([SECURITY](SECURITY.md)).
- **Carry it onto a new release** with `modjolt update`, or ask *"Update my app to the new release and keep my mods."* Every mod's checks run again; if they fail, your agent helps repair the mod, and your working version stays until the update is verified. Nothing updates in the background ([UPGRADING](docs/UPGRADING.md)).
- **Recover** with `modjolt discard`, `modjolt undo` or `modjolt abort`. That restores code, not the app's stored data: back up first ([UPGRADING](docs/UPGRADING.md#roll-back-an-app)).

<p align="center"><img src="docs/brand/landing/keep-it.png" alt="Your app today: version 1 with your mods, pinned and working. 1, a new release upstream: you choose when to move. 2, verify on version 2: each mod's checks run. 3, repair if needed: your agent helps, guided by the checks. Then either verified, version 2 with your mods, or not verified, and your working version 1 stays. Nothing updates in the background. Checks catch what they test; undo restores code, not app data." width="100%"></p>

<p align="center"><img src="docs/brand/landing/share-the-feature.png" alt="Diagram. My customized app: the app version 1 with two mods on top, your feature and a friend's mod. Then: 1 upstream update, version 2 is out; 2 verify behavior, each mod's checks run again; 3 repair if needed, your agent helps fix what fails; 4 keep a working version, if not verified the old one stays. Result: the app version 2 with both mods, checks passed. To share it: a fork is the whole customized app, hard to update and combine; a mod is one feature and one pinned GitHub link that others can install, combine or build on." width="100%"></p>

<p align="center"><img src="docs/brand/landing/make-keep-share.gif" alt="A 36-second story: a cover showing Excalidraw with isometric dots, then Excalidraw as it ships with grid lines; the request for a dot grid; the dot grid working; the mod's folder on GitHub with its intent, code change, checks and pins; a second mod by another author adding isometric dots on top; the pinned link someone else pastes; Excalidraw updating from 0.18.0 to 0.18.1 with both mods' checks passing again without repair; and the line Make the feature. Keep the change." width="100%"></p>

<p align="center"><sub>Real screenshots and checks from the mods' verification runs, assembled into a slideshow. The Excalidraw 0.18.0 → 0.18.1 update was a patch release; bigger updates are more likely to need repair. The two mod authors are simulated personas. <a href="docs/images/DEMO-NOTES.md">How the demo was made</a>.</sub></p>

## The catalog

<!-- CATALOG:BEGIN -->
**20 of 34 mods are ready to use today**: someone else can install and check them with ModJolt 0.4.0-rc.5, natively on macOS, in ModJolt's opt-in Linux VM on a Mac, or on Linux as checked in our Debian VM. The other 14 are published with their checks and evidence, but are **waiting** for a checked way to install them; they don't count as ready until they have one.

| App | Mod | What you get | Verified on | On a Mac | On Linux | Ready |
|---|---|---|---|---|---|---|
| **[Excalidraw](https://github.com/excalidraw/excalidraw)** | [dot-grid](https://github.com/modjolt/excalidraw-dot-grid) | Dot-grid paper instead of grid lines, switchable from Excalidraw's own menu. | v0.18.1 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
|  | [iso-dot-grid](https://github.com/modjolt/excalidraw-isometric-grid) | Isometric dot paper for sketching 3D boxes and isometric diagrams. | v0.18.1 | not a Mac install | runs; checked in a Debian VM | **ready**: Linux |
|  | [arrowhead-size](https://github.com/modjolt/excalidraw-arrowhead-size) | Small / Medium / Large arrowheads per arrow, from the properties panel; Medium is stock; saved in the drawing. | v0.18.1 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
|  | [paste-table](https://github.com/modjolt/excalidraw-paste-table) | Paste cells copied from a spreadsheet (Google Sheets, Excel) as a grouped hand-drawn table; chart pasting, text and elements unchanged. | v0.18.1 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
|  | [corner-roundness](https://github.com/modjolt/excalidraw-corner-radius) | Small, medium or large corner radius for round rectangles, per rectangle. | v0.18.1 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
| **[Swagger UI](https://github.com/swagger-api/swagger-ui)** | [oauth-scopes](https://github.com/modjolt/swagger-ui-oauth-scopes) | The OAuth scopes each operation requires, shown next to its padlock in Swagger UI. | v5.36.0 | not a Mac install | known issue | waiting |
|  | [model-links](https://github.com/modjolt/swagger-ui-model-links) | Deep links to schemas in Swagger UI: a URL per schema and a jump icon next to every $ref type. | v5.36.0 | not a Mac install | known issue | waiting |
|  | [example-placeholders](https://github.com/modjolt/swagger-ui-example-placeholders) | Parameter examples show as placeholders in Try it out instead of being sent as values; defaults still fill in. | v5.36.0 | not a Mac install | known issue | waiting |
|  | [lock-icon](https://github.com/modjolt/swagger-ui-lock-icon) | Swagger UI padlocks closed until you authorize, open after, like a real lock. | v5.36.0 | not a Mac install | known issue | waiting |
| **[CyberChef](https://github.com/gchq/CyberChef)** | [brotli](https://github.com/modjolt/cyberchef-brotli) | Brotli Compress and Brotli Decompress operations in CyberChef, lazily loaded. | v11.7.0 | not a Mac install | runs; checked in a Debian VM | **ready**: Linux |
|  | [zstd](https://github.com/modjolt/cyberchef-zstd) | Zstd Compress and Decompress operations in CyberChef, with Detect File Type and Magic support. | v11.7.0 | not a Mac install | not checked yet | waiting |
|  | [svg](https://github.com/modjolt/cyberchef-svg-render) | Render Image shows SVG safely (as an image, no scripts run), with an optional background. | v11.7.0 | not a Mac install | runs; checked in a Debian VM | **ready**: Linux |
| **[ATT&CK Navigator](https://github.com/mitre-attack/attack-navigator)** | [start-view](https://github.com/modjolt/attack-navigator-start-view) | Choose ATT&CK Navigator's matrix layout from the link or config.json, and its starting theme from config.json. | v5.3.2 | not a Mac install | not checked yet | waiting |
| **[ChartDB](https://github.com/chartdb/chartdb)** | [comments-on-diagram](https://github.com/modjolt/chartdb-table-comments) | Table and column comments written on the ChartDB diagram (and in image exports). | v1.21.0 | not a Mac install | not checked yet | waiting |
| **[commitizen](https://github.com/commitizen/cz-cli)** | [hook-first](https://github.com/modjolt/cz-cli-hook-first) | Run the git pre-commit hook before the commitizen prompt, so a failing hook doesn't discard your message. | v6.1.0 | not checked yet | runs; checked in a Debian VM | **ready**: Linux |
| **[cryptii](https://github.com/cryptii/cryptii)** | [base58](https://github.com/modjolt/cryptii-base58) | Base58 and Base58Check encoding in cryptii, with Bitcoin, Flickr, Ripple or custom alphabets. | v4.0.11 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
| **[Docusaurus](https://github.com/facebook/docusaurus)** | [code-wrap-default](https://github.com/modjolt/docusaurus-code-wrap-default) | A site-wide option to wrap Docusaurus code blocks by default, keeping the per-block toggle. | v3.10.2 | not a Mac install | not checked yet | waiting |
| **[drawDB](https://github.com/drawdb-io/drawdb)** | [crows-foot](https://github.com/modjolt/drawdb-crows-foot) | Crow's foot notation for relationships in drawDB (View > Crow's foot notation). | v1.9.0 | not a Mac install | known issue | waiting |
| **[fd](https://github.com/sharkdp/fd)** | [config-file](https://github.com/modjolt/fd-config-file) | fd reads default options from a config file named by FD_CONFIG_PATH (opt-in); the command line wins and --no-config skips it. | v10.5.2 | runs natively | not checked yet | **ready**: Mac |
| **[Flame](https://github.com/pawelmalak/flame)** | [simple-icons](https://github.com/modjolt/flame-simple-icons) | Brand icons from Simple Icons (si:github) for Flame apps and bookmarks, drawn like its Material Design icons. | v2.4.0 | not a Mac install | not checked yet | waiting |
| **[GraphQL Voyager](https://github.com/APIs-guru/graphql-voyager)** | [export-image](https://github.com/modjolt/graphql-voyager-export-image) | Export GraphQL Voyager's schema graph as a self-contained SVG or a PNG at 1x/2x/4x. | v2.1.0 | not a Mac install | runs; checked in a Debian VM | **ready**: Linux |
| **[Hollama](https://github.com/fmaclen/hollama)** | [edit-reply](https://github.com/modjolt/hollama-edit-reply) | Edit an assistant reply in Hollama, so later turns use the corrected text instead of the wrong answer. | 0.39.0 | not a Mac install | not checked yet | waiting |
| **[Homer](https://github.com/homer-dashboard/homer)** | [collapsible-groups](https://github.com/modjolt/homer-collapsible-groups) | Collapsible service groups in the Homer dashboard, remembered per group; collapsed: true in config. | v26.12.1 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
| **[IT Tools](https://github.com/CorentinTh/it-tools)** | [uuid-v6-v7](https://github.com/modjolt/it-tools-uuid-v6-v7) | UUID v6 and v7 (RFC 9562) in the IT Tools UUID generator, in creation order. | v2024.10.22-7ca5933 | not a Mac install | not checked yet | waiting |
| **[json-server](https://github.com/typicode/json-server)** | [delay](https://github.com/modjolt/json-server-delay) | A `--delay` option (in milliseconds) for json-server v1, removed upstream, to test front ends against a slow API. | v1.0.0-beta.15 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[Mermaid](https://github.com/mermaid-js/mermaid)** | [er-not-null](https://github.com/modjolt/mermaid-er-not-null) | An NN (NOT NULL) attribute key in Mermaid erDiagram, alongside PK, FK and UK. | mermaid@12.4.1 | not a Mac install | not checked yet | waiting |
| **[mermaid-cli](https://github.com/mermaid-js/mermaid-cli)** | [watch](https://github.com/modjolt/mermaid-cli-watch) | mmdc --watch: re-render a Mermaid diagram every time the input file is saved. | 12.2.0 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
| **[Netron](https://github.com/lutzroeder/netron)** | [tensor-heatmap](https://github.com/modjolt/netron-tensor-heatmap) | See a weight tensor as a colour heatmap under its values in Netron's sidebar. | v9.4.0 | not a Mac install | not checked yet | waiting |
| **[npm-check-updates](https://github.com/raineorshine/npm-check-updates)** | [changelog-links](https://github.com/modjolt/npm-check-updates-changelog-links) | Changelog or release-notes links for each package npm-check-updates wants to upgrade. | v23.1.1 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[pyenv](https://github.com/pyenv/pyenv)** | [pyproject](https://github.com/modjolt/pyenv-pyproject) | pyenv picks the Python version from pyproject.toml requires-python when a project has no .python-version (opt-in). | v2.9.0 | runs natively | not checked yet | **ready**: Mac |
| **[reveal.js](https://github.com/hakimel/reveal.js)** | [default-background](https://github.com/modjolt/revealjs-default-background) | One default background on .slides for every slide in reveal.js; a slide's own background still wins. | 6.0.2 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
| **[SVGOMG](https://github.com/jakearchibald/svgomg)** | [remove-data-attrs](https://github.com/modjolt/svgomg-remove-data-attrs) | A Remove data-* attributes switch in SVGOMG, off by default, for the data-name clutter Illustrator and Figma write. | main@f925656 | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
| **[TensorFlow Playground](https://github.com/tensorflow/playground)** | [custom-data](https://github.com/modjolt/playground-custom-data) | Load your own CSV or JSON points into TensorFlow Playground and train on them. | 02469bd | inside ModJolt's Linux VM | runs; checked in a Debian VM | **ready**: Mac via Linux VM, Linux |
| **[Uptime Kuma](https://github.com/louislam/uptime-kuma)** | [status-ping-chart](https://github.com/modjolt/uptime-kuma-status-ping-chart) | Opt-in ping charts on Uptime Kuma status pages, with a public endpoint limited to the page's monitors. | 2.5.13 | not a Mac install | runs; checked in a Debian VM | **ready**: Linux |

*On a Mac and On Linux say where the app runs when you add the mod as someone else's mod with ModJolt 0.4.0-rc.5. On a Mac, **runs natively**: the app runs on the Mac and its checks passed there. **inside ModJolt's Linux VM**: not a native Mac app; the app and its checks run in ModJolt's opt-in Linux VM on the Mac (`brew install lima`, then `modjolt vm setup` once). **not a Mac install**: its checks drive a browser, which ModJolt starts for someone else's code only on Linux, and it has not been checked in the VM. On Linux, **runs; checked in a Debian VM**: checked in the maintainers' Debian 13 virtual machine, not on hardware. **not checked yet** and **known issue** are explained on the mod's page. **Ready**: checked on at least one of these. Details: [PLATFORMS](docs/PLATFORMS.md).*
<!-- CATALOG:END -->

**More:** [the full catalog with the requests each mod answers](docs/CATALOG.md) · [community mods by topic](https://github.com/search?q=topic%3Amodjolt-mod+is%3Apublic+fork%3Atrue+-user%3Amodjolt&type=repositories) (made by others, not by ModJolt; read a mod's page before you use it) · [reviewed examples](examples/NOTICE.md) for Prettier, fd and Gotify

Official mods are published by ModJolt, not made or endorsed by the apps' projects, and each is for your own local copy of the app.

<a name="early-access"></a>

## Early access: what is and isn't verified

- **No signed-in, live Claude Code conversation has been tested.** The plugin was installed and its `modjolt` command run with Claude Code's own plugin tools in a clean configuration.
- **No real GitHub publication of a community mod through `modjolt publish` has been tested.**
- **No person outside the project has approved a mod.** Approvals in our tests were given by a labelled test harness.
- **The claude.ai plugin directory refuses plugins that ship a `bin/` folder**, so this plugin is installed from GitHub as above.
- **There is no measured comparison with plain Claude Code**, that is, with asking Claude Code to change an app directly.
- Linux is checked in a Debian virtual machine only, not on hardware; Intel Macs, Windows, WSL2 and other coding agents are not tested ([PLATFORMS](docs/PLATFORMS.md)).

<a name="built-for-trust-not-blind-execution"></a>

## Built for trust

- **Verified behavior.** "Verified" means a mod's own checks pass against the real app: not a security certification, and not the app's whole test suite.
- **Your consent.** Nothing of someone else's mod runs until you approve it in your own Terminal, after seeing what it changes. That is not a hard barrier against an agent allowed to run any command as you: keep your agent's permission prompts on.
- **Isolation, then your rights.** Approved checks, installs and builds run in the operating system's sandbox (macOS `sandbox-exec`, Linux bubblewrap); if it is not available, nothing runs. The customized app you then open runs with your own rights.
- **Undo is code-only.** Use a fresh copy and disposable data for your first tries.

[Security model and limitations](SECURITY.md) · [Measured evidence and its limits](docs/EVIDENCE.md)

## Docs

[Step by step (QUICKSTART)](docs/QUICKSTART.md) · [Platforms](docs/PLATFORMS.md) · [Upgrade, roll back, uninstall](docs/UPGRADING.md) · [Security](SECURITY.md) · [Full catalog](docs/CATALOG.md) · [The mod format](spec/mod-format.md) · [The guide your agent reads](skill/SKILL.md) · [Changelog](CHANGELOG.md) · Advanced: [CLI-only install](docs/QUICKSTART.md#install-only)

## Tried it? Tell us (two minutes, optional)

- **It worked, or almost:** [report your install](https://github.com/modjolt/modjolt/issues/new?template=it-worked.yml). Real installs are how we learn what works.
- **Stuck:** ask in [Q&A](https://github.com/modjolt/modjolt/discussions/categories/q-a). We answer.
- **Want a feature in an app:** [request a mod](https://github.com/modjolt/modjolt/issues/new?template=mod-idea.md), or support for [an app or system](https://github.com/modjolt/modjolt/issues/new?template=new-app.yml).
- **Made a mod:** [share it](https://github.com/modjolt/modjolt/issues/new?template=share-mod.yml) or post it in [Show and tell](https://github.com/modjolt/modjolt/discussions/categories/show-and-tell).
- **Contribute:** see [CONTRIBUTING](CONTRIBUTING.md), or [report an issue](https://github.com/modjolt/modjolt/issues).

No ModJolt account, no ModJolt server, no telemetry; ModJolt never calls an AI model itself. ModJolt is an independent open-source project, not affiliated with or endorsed by the apps it modifies. Engine: [Apache-2.0](LICENSE), with [NOTICE](NOTICE). Each mod's code change follows the licence of the app it changes.

---

<p align="center">Vibe coding lets you build software. <strong>Vibe modding lets you make existing software your own.</strong></p>
