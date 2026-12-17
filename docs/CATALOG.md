# The ModJolt catalog

40 official mods for 28 open-source apps. Each one except [Excalidraw gravity](https://github.com/modjolt/excalidraw-gravity) answers a real request from that app's community. Each is verified on the exact app version shown (its check fails on the stock app and passes with the mod), and has a copy-paste install request on its own page.

Official mods are published by ModJolt; they are not made or endorsed by the apps' projects, and verification is not a security review. Community mods live in their authors' own repositories: [browse by topic](https://github.com/search?q=topic%3Amodjolt-mod+is%3Apublic+fork%3Atrue+-user%3Amodjolt&type=repositories).

**All 40 mods are ready to use today**: 36 install with ModJolt 0.4.0-rc.6, on a Mac, or on Linux as checked in our Debian VM, and 4 as a ready download for Linux, Windows and Mac. The table says where each one runs.

**Excalidraw** &nbsp;<sub>[excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) · 6 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [dot-grid](https://github.com/modjolt/excalidraw-dot-grid) | Dot-grid paper instead of grid lines, switchable from Excalidraw's own menu. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#6773](https://github.com/excalidraw/excalidraw/issues/6773) ([answer](https://github.com/excalidraw/excalidraw/issues/6773#issuecomment-7650276803)) |
| [iso-dot-grid](https://github.com/modjolt/excalidraw-isometric-grid) | Isometric dot paper for sketching 3D boxes and isometric diagrams. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | — |
| [arrowhead-size](https://github.com/modjolt/excalidraw-arrowhead-size) | Small / Medium / Large arrowheads per arrow, from the properties panel; Medium is stock; saved in the drawing. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#6712](https://github.com/excalidraw/excalidraw/issues/6712) ([answer](https://github.com/excalidraw/excalidraw/issues/6712#issuecomment-7650276230)) |
| [paste-table](https://github.com/modjolt/excalidraw-paste-table) | Paste cells copied from a spreadsheet (Google Sheets, Excel) as a grouped hand-drawn table; chart pasting, text and elements unchanged. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#3762](https://github.com/excalidraw/excalidraw/issues/3762) ([answer](https://github.com/excalidraw/excalidraw/issues/3762#issuecomment-7650276464)), [excalidraw#4847](https://github.com/excalidraw/excalidraw/issues/4847) ([answer](https://github.com/excalidraw/excalidraw/issues/4847#issuecomment-7802689017)) |
| [corner-roundness](https://github.com/modjolt/excalidraw-corner-radius) | Small, medium or large corner radius for round rectangles, per rectangle. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#3600](https://github.com/excalidraw/excalidraw/issues/3600) ([answer](https://github.com/excalidraw/excalidraw/issues/3600#issuecomment-7650337046)) |
| [gravity](https://github.com/modjolt/excalidraw-gravity) | Drawings obey gravity: shapes fall and stack, arrows hang like ropes, locked shapes hold still, and undo puts it all back. | v0.18.1 | runs; its checks do not | not checked yet | **ready**: Mac | — |

**Swagger UI** &nbsp;<sub>[swagger-api/swagger-ui](https://github.com/swagger-api/swagger-ui) · 5 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [oauth-scopes](https://github.com/modjolt/swagger-ui-oauth-scopes) | The OAuth scopes each operation requires, shown next to its padlock in Swagger UI. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#5062](https://github.com/swagger-api/swagger-ui/issues/5062) ([answer](https://github.com/swagger-api/swagger-ui/issues/5062#issuecomment-7654951443)) |
| [variant-examples](https://github.com/modjolt/swagger-ui-variant-examples) | An example for every oneOf and anyOf variant in Swagger UI, in responses and request bodies, with a menu to choose. | v5.36.0 | runs natively | not checked yet | **ready**: Mac | [swagger-ui#3803](https://github.com/swagger-api/swagger-ui/issues/3803) ([answer](https://github.com/swagger-api/swagger-ui/issues/3803#issuecomment-7801113221)), [swagger-ui#10765](https://github.com/swagger-api/swagger-ui/issues/10765) |
| [model-links](https://github.com/modjolt/swagger-ui-model-links) | Deep links to schemas in Swagger UI: a URL per schema and a jump icon next to every $ref type. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#1369](https://github.com/swagger-api/swagger-ui/issues/1369) ([answer](https://github.com/swagger-api/swagger-ui/issues/1369#issuecomment-7655726250)) |
| [example-placeholders](https://github.com/modjolt/swagger-ui-example-placeholders) | Parameter examples show as placeholders in Try it out instead of being sent as values; defaults still fill in. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#5776](https://github.com/swagger-api/swagger-ui/issues/5776) ([answer](https://github.com/swagger-api/swagger-ui/issues/5776#issuecomment-7661045779)) |
| [lock-icon](https://github.com/modjolt/swagger-ui-lock-icon) | Swagger UI padlocks closed until you authorize, open after, like a real lock. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#4402](https://github.com/swagger-api/swagger-ui/issues/4402) |

**CyberChef** &nbsp;<sub>[gchq/CyberChef](https://github.com/gchq/CyberChef) · 3 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [brotli](https://github.com/modjolt/cyberchef-brotli) | Brotli Compress and Brotli Decompress operations in CyberChef, lazily loaded. | v11.7.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [CyberChef#914](https://github.com/gchq/CyberChef/issues/914) ([answer](https://github.com/gchq/CyberChef/issues/914#issuecomment-7654742034)) |
| [zstd](https://github.com/modjolt/cyberchef-zstd) | Zstd Compress and Decompress operations in CyberChef, with Detect File Type and Magic support. | v11.7.0 | runs; its checks do not | not checked yet | **ready**: Mac | [CyberChef#1470](https://github.com/gchq/CyberChef/issues/1470) ([answer](https://github.com/gchq/CyberChef/issues/1470#issuecomment-7657629493)) |
| [svg](https://github.com/modjolt/cyberchef-svg-render) | Render Image shows SVG safely (as an image, no scripts run), with an optional background. | v11.7.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [CyberChef#1393](https://github.com/gchq/CyberChef/issues/1393) ([answer](https://github.com/gchq/CyberChef/issues/1393#issuecomment-7661486025)) |

**VS Code** &nbsp;<sub>[microsoft/vscode](https://github.com/microsoft/vscode) · 2 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [ui-font](https://github.com/modjolt/vscode-ui-font) | Two settings, workbench.fontFamily and workbench.fontSize, change the font and the size of the whole VS Code interface at once. Code and the terminal keep their own. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac | [vscode#519](https://github.com/microsoft/vscode/issues/519) ([answer](https://github.com/microsoft/vscode/issues/519#issuecomment-7783945051)) |
| [mouse-shortcuts](https://github.com/modjolt/vscode-mouse-shortcuts) | Mouse buttons and the wheel in keybindings.json: middle click, side buttons, ctrl+click or any combination can run any VS Code command, and built-in clicks can be turned off. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac | [vscode#3130](https://github.com/microsoft/vscode/issues/3130) ([answer](https://github.com/microsoft/vscode/issues/3130#issuecomment-7813298099)) |

**ChartDB** &nbsp;<sub>[chartdb/chartdb](https://github.com/chartdb/chartdb) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [comments-on-diagram](https://github.com/modjolt/chartdb-table-comments) | Table and column comments written on the ChartDB diagram (and in image exports). | v1.21.0 | runs; its checks do not | not checked yet | **ready**: Mac | [chartdb#186](https://github.com/chartdb/chartdb/issues/186) ([answer](https://github.com/chartdb/chartdb/issues/186#issuecomment-7650286081)) |

**commitizen** &nbsp;<sub>[commitizen/cz-cli](https://github.com/commitizen/cz-cli) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [hook-first](https://github.com/modjolt/cz-cli-hook-first) | Run the git pre-commit hook before the commitizen prompt, so a failing hook doesn't discard your message. | v6.1.0 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux | [cz-cli#604](https://github.com/commitizen/cz-cli/issues/604) ([answer](https://github.com/commitizen/cz-cli/issues/604#issuecomment-7669333529)) |

**cryptii** &nbsp;<sub>[cryptii/cryptii](https://github.com/cryptii/cryptii) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [base58](https://github.com/modjolt/cryptii-base58) | Base58 and Base58Check encoding in cryptii, with Bitcoin, Flickr, Ripple or custom alphabets. | v4.0.11 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [cryptii#96](https://github.com/cryptii/cryptii/issues/96) ([answer](https://github.com/cryptii/cryptii/issues/96#issuecomment-7667970796)) |

**Docusaurus** &nbsp;<sub>[facebook/docusaurus](https://github.com/facebook/docusaurus) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [code-wrap-default](https://github.com/modjolt/docusaurus-code-wrap-default) | A site-wide option to wrap Docusaurus code blocks by default, keeping the per-block toggle. | v3.10.2 | runs; its checks do not | not checked yet | **ready**: Mac | [docusaurus#7875](https://github.com/meta/docusaurus/issues/7875) |

**fd** &nbsp;<sub>[sharkdp/fd](https://github.com/sharkdp/fd) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [config-file](https://github.com/modjolt/fd-config-file) | fd reads default options from a config file named by FD_CONFIG_PATH (opt-in); the command line wins and --no-config skips it. | v10.5.2 | runs natively | not checked yet | **ready**: Mac | [fd#362](https://github.com/sharkdp/fd/issues/362) |

**Flame** &nbsp;<sub>[pawelmalak/flame](https://github.com/pawelmalak/flame) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [simple-icons](https://github.com/modjolt/flame-simple-icons) | Brand icons from Simple Icons (si:github) for Flame apps and bookmarks, drawn like its Material Design icons. | v2.4.0 | runs; its checks do not | not checked yet | **ready**: Mac | [flame#364](https://github.com/pawelmalak/flame/issues/364) ([answer](https://github.com/pawelmalak/flame/issues/364#issuecomment-7654950478)) |

**FullCalendar** &nbsp;<sub>[fullcalendar/fullcalendar](https://github.com/fullcalendar/fullcalendar) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [infinite-month](https://github.com/modjolt/fullcalendar-infinite-scroll) | A month calendar that scrolls on without an end, in both directions, with the title following along. For React, Vue, Angular and plain JavaScript. | v7.2.0 | runs; its checks do not | not checked yet | yes, as a [download](https://github.com/modjolt/fullcalendar-infinite-scroll/releases/latest) | [fullcalendar#2276](https://github.com/fullcalendar/fullcalendar/issues/2276) ([answer](https://github.com/fullcalendar/fullcalendar/issues/2276#issuecomment-7822684569)) |

**GraphQL Voyager** &nbsp;<sub>[APIs-guru/graphql-voyager](https://github.com/APIs-guru/graphql-voyager) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [export-image](https://github.com/modjolt/graphql-voyager-export-image) | Export GraphQL Voyager's schema graph as a self-contained SVG or a PNG at 1x/2x/4x. | v2.1.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [graphql-voyager#62](https://github.com/APIs-guru/graphql-voyager/issues/62) ([answer](https://github.com/APIs-guru/graphql-voyager/issues/62#issuecomment-7661862916)) |

**Helm** &nbsp;<sub>[helm/helm](https://github.com/helm/helm) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [package-values](https://github.com/modjolt/helm-package-values) | helm package takes --set and --values, so CI can put an image tag into a chart while packaging it, and values.yaml keeps its comments. | v4.3.3 | runs natively | not checked yet | yes, as a [download](https://github.com/modjolt/helm-package-values/releases/latest) | [helm#3141](https://github.com/helm/helm/issues/3141) ([answer](https://github.com/helm/helm/issues/3141#issuecomment-7822095586)) |

**Homer** &nbsp;<sub>[homer-dashboard/homer](https://github.com/homer-dashboard/homer) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [collapsible-groups](https://github.com/modjolt/homer-collapsible-groups) | Collapsible service groups in the Homer dashboard, remembered per group; collapsed: true in config. | v26.12.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [homer#161](https://github.com/homer-dashboard/homer/issues/161) ([answer](https://github.com/homer-dashboard/homer/issues/161#issuecomment-7654325817)) |

**HTTPie** &nbsp;<sub>[httpie/cli](https://github.com/httpie/cli) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [curl-command](https://github.com/modjolt/httpie-to-curl) | Add --curl to any HTTPie command and it prints the same request as a curl command, with logins, saved sessions, forms and files. | 3.2.4 | runs natively | not checked yet | yes, as a [download](https://github.com/modjolt/httpie-to-curl/releases/latest) | [cli#325](https://github.com/httpie/cli/issues/325) ([answer](https://github.com/httpie/cli/issues/325#issuecomment-7819158631)) |

**json-server** &nbsp;<sub>[typicode/json-server](https://github.com/typicode/json-server) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [delay](https://github.com/modjolt/json-server-delay) | A `--delay` option (in milliseconds) for json-server v1, removed upstream, to test front ends against a slow API. | v1.0.0-beta.15 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux | [json-server#1545](https://github.com/typicode/json-server/issues/1545) ([answer](https://github.com/typicode/json-server/issues/1545#issuecomment-7657372190)), [json-server#1534](https://github.com/typicode/json-server/issues/1534) |

**mermaid-cli** &nbsp;<sub>[mermaid-js/mermaid-cli](https://github.com/mermaid-js/mermaid-cli) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [watch](https://github.com/modjolt/mermaid-cli-watch) | mmdc --watch: re-render a Mermaid diagram every time the input file is saved. | 12.2.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [mermaid-cli#930](https://github.com/mermaid-js/mermaid-cli/issues/930) ([answer](https://github.com/mermaid-js/mermaid-cli/issues/930#issuecomment-7670475343)), [mermaid-cli#1011](https://github.com/mermaid-js/mermaid-cli/issues/1011) |

**Netron** &nbsp;<sub>[lutzroeder/netron](https://github.com/lutzroeder/netron) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [tensor-heatmap](https://github.com/modjolt/netron-tensor-heatmap) | See a weight tensor as a colour heatmap under its values in Netron's sidebar. | v9.4.0 | runs; its checks do not | not checked yet | **ready**: Mac | [netron#65](https://github.com/lutzroeder/netron/issues/65) ([answer](https://github.com/lutzroeder/netron/issues/65#issuecomment-7657682534)) |

**npm-check-updates** &nbsp;<sub>[raineorshine/npm-check-updates](https://github.com/raineorshine/npm-check-updates) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [changelog-links](https://github.com/modjolt/npm-check-updates-changelog-links) | Changelog or release-notes links for each package npm-check-updates wants to upgrade. | v23.1.1 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux | [npm-check-updates#570](https://github.com/raineorshine/npm-check-updates/issues/570) ([answer](https://github.com/raineorshine/npm-check-updates/issues/570#issuecomment-7670053767)) |

**nvm** &nbsp;<sub>[nvm-sh/nvm](https://github.com/nvm-sh/nvm) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [node-version-file](https://github.com/modjolt/nvm-node-version-file) | nvm picks the Node.js version from a .node-version file when a project has no .nvmrc. | v0.42.0 | runs natively | not checked yet | **ready**: Mac | [nvm#794](https://github.com/nvm-sh/nvm/issues/794) |

**prettier** &nbsp;<sub>[prettier/prettier](https://github.com/prettier/prettier) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [keep-my-code](https://github.com/modjolt/prettier-keep-my-code) | Keep method chains and destructuring on several lines in Prettier, print void tags without a slash, and ignore a range of lines in JavaScript, TypeScript, CSS and HTML. | 3.10.3 | runs natively | not checked yet | **ready**: Mac | [prettier#5246](https://github.com/prettier/prettier/issues/5246), [prettier#5287](https://github.com/prettier/prettier/issues/5287), [prettier#7884](https://github.com/prettier/prettier/issues/7884) ([answer](https://github.com/prettier/prettier/issues/7884#issuecomment-7802404359)), [prettier#2550](https://github.com/prettier/prettier/issues/2550) |

**pyenv** &nbsp;<sub>[pyenv/pyenv](https://github.com/pyenv/pyenv) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [pyproject](https://github.com/modjolt/pyenv-pyproject) | pyenv picks the Python version from pyproject.toml requires-python when a project has no .python-version (opt-in). | v2.9.0 | runs natively | not checked yet | **ready**: Mac | [pyenv#1233](https://github.com/pyenv/pyenv/issues/1233) ([answer](https://github.com/pyenv/pyenv/issues/1233#issuecomment-7674445078)) |

**reveal.js** &nbsp;<sub>[hakimel/reveal.js](https://github.com/hakimel/reveal.js) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [default-background](https://github.com/modjolt/revealjs-default-background) | One default background on .slides for every slide in reveal.js; a slide's own background still wins. | 6.0.2 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [reveal.js#1227](https://github.com/hakimel/reveal.js/issues/1227) ([answer](https://github.com/hakimel/reveal.js/issues/1227#issuecomment-7659888620)) |

**SVGOMG** &nbsp;<sub>[jakearchibald/svgomg](https://github.com/jakearchibald/svgomg) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [remove-data-attrs](https://github.com/modjolt/svgomg-remove-data-attrs) | A Remove data-* attributes switch in SVGOMG, off by default, for the data-name clutter Illustrator and Figma write. | main@f925656 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [svgomg#154](https://github.com/jakearchibald/svgomg/issues/154) ([answer](https://github.com/jakearchibald/svgomg/issues/154#issuecomment-7655422070)) |

**TensorFlow Playground** &nbsp;<sub>[tensorflow/playground](https://github.com/tensorflow/playground) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [custom-data](https://github.com/modjolt/playground-custom-data) | Load your own CSV or JSON points into TensorFlow Playground and train on them. | 02469bd | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [playground#119](https://github.com/tensorflow/playground/issues/119) ([answer](https://github.com/tensorflow/playground/issues/119#issuecomment-7667970632)) |

**TypeScript** &nbsp;<sub>[microsoft/TypeScript](https://github.com/microsoft/TypeScript) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [ignore-blocks](https://github.com/modjolt/typescript-ignore-blocks) | @ts-ignore-start and @ts-ignore-end around a whole block or a group of imports, the same for @ts-expect-error, and @ts-ignore TS2345 to ignore only the errors you name. | v7.0.2 | runs natively | not checked yet | yes, as a [download](https://github.com/modjolt/typescript-ignore-blocks/releases/latest) | [TypeScript#19573](https://github.com/microsoft/TypeScript/issues/19573) ([answer](https://github.com/microsoft/TypeScript/issues/19573#issuecomment-7819316096)), [TypeScript#19139](https://github.com/microsoft/TypeScript/issues/19139) |

**Uptime Kuma** &nbsp;<sub>[louislam/uptime-kuma](https://github.com/louislam/uptime-kuma) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [status-ping-chart](https://github.com/modjolt/uptime-kuma-status-ping-chart) | Opt-in ping charts on Uptime Kuma status pages, with a public endpoint limited to the page's monitors. | 2.5.13 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [uptime-kuma#637](https://github.com/louislam/uptime-kuma/issues/637) |

**uv** &nbsp;<sub>[astral-sh/uv](https://github.com/astral-sh/uv) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [uv-tasks](https://github.com/modjolt/uv-tasks) | Name your project's commands in pyproject.toml under [tool.uv.tasks] and run them with uv run, with arguments, environment variables and chains. | 0.13.16 | runs natively | not checked yet | **ready**: Mac | [uv#5903](https://github.com/astral-sh/uv/issues/5903) |

*On a Mac and On Linux say where the app runs when you add the mod as someone else's mod with ModJolt 0.4.0-rc.6. On a Mac, **runs natively**: the app runs on the Mac and its checks passed there. **runs; its checks do not**: we installed and built it on a Mac and tried the feature there. Its checks need a browser, which ModJolt does not start for someone else's code on a Mac, so ModJolt marks it NOT CHECKED ON THIS MAC. **not a Mac install**: it did not install, build or work when we tried it on a Mac. On Linux, **runs; checked in a Debian VM**: checked in the maintainers' Debian 13 virtual machine, not on hardware. **not checked yet** and **known issue** are explained on the mod's page. **Ready**: checked on at least one of these. Details: [PLATFORMS](PLATFORMS.md).*

---

[← Back to ModJolt](../README.md) · [Make your own](../README.md#make-your-own)
