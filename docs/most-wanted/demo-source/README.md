# How the Excalidraw demo file is built

`excalidraw-5-mods.html` is [Excalidraw](https://github.com/excalidraw/excalidraw) v0.18.1 with five ModJolt mods applied, plus the small page in this folder that shows them. It is unofficial, and not made or endorsed by the Excalidraw team.

The mods:

- [modjolt/excalidraw-dot-grid](https://github.com/modjolt/excalidraw-dot-grid/tree/fe5864ca9d29f920c2625f40c44d5ecaeb20b1f3/dot-grid)
- [modjolt/excalidraw-isometric-grid](https://github.com/modjolt/excalidraw-isometric-grid/tree/1c8e343f252e2c7ef6ad4b41dc2f7231f55e4f95/iso-dot-grid)
- [modjolt/excalidraw-arrowhead-size](https://github.com/modjolt/excalidraw-arrowhead-size/tree/a2309a628313ad182c3c96d4cdbb04b489ea7be1/arrowhead-size)
- [modjolt/excalidraw-paste-table](https://github.com/modjolt/excalidraw-paste-table/tree/abc77b35762e1803ba5049c1e8cb3db7e4361a65/paste-table)
- [modjolt/excalidraw-corner-radius](https://github.com/modjolt/excalidraw-corner-radius/tree/3de2e478964ae31be4beaf215f7048cbfb924e2b/corner-roundness)

SHA-256 of the published file:

```text
01dd3463ff6124e4e99116c190d1d4f6bd511a661cd83aa5cdd2504641d54139  excalidraw-5-mods.html
```

## Build it yourself

1. Check out Excalidraw at commit `a2ec2889babf7d2295469c6d90ebe77fae57df84` and run `yarn install`.
2. Apply each mod's `patch.diff`.
3. Copy this folder into the checkout as `demo-app`.
4. Run `node_modules/.bin/vite build -c demo-app/vite.config.mts`. The result is `demo-out/index.html`.

A build on another machine may not be byte-identical.

## What is different from Excalidraw

- The five mods, and the panel on the right.
- The Chinese handwriting font is left out to keep the file small. Chinese, Japanese and Korean text uses a system font.
- No live collaboration, sharing links or AI features.

Opened from disk with the network off, in Chrome at desktop and phone sizes, it started and drew with no errors and made no network requests. Other browsers were not tested.

Excalidraw is MIT licensed. The licences of Excalidraw, its fonts and the bundled packages are at the end of the HTML file.
