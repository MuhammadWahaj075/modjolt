# How the gravity demo file is built

`excalidraw-gravity.html` is [Excalidraw](https://github.com/excalidraw/excalidraw) v0.18.1 with one ModJolt mod, [gravity](https://github.com/modjolt/excalidraw-gravity/tree/05d0b8a8da6f21a7741f84b7de115ea212e0641e/gravity), plus the small page in this folder that shows it. It is unofficial, and not made or endorsed by the Excalidraw team.

SHA-256 of the published file:

```text
4e6f07ba9c4943dd7f16af1ff7ecfa19d983ad6a661d38d7311f694a65b3794f  excalidraw-gravity.html
```

## Build it yourself

1. Check out Excalidraw at commit `a2ec2889babf7d2295469c6d90ebe77fae57df84` and run `yarn install`.
2. Apply the mod's `patch.diff`.
3. Copy this folder into the checkout as `demo-app`.
4. Run `node_modules/.bin/vite build -c demo-app/vite.config.mts`. The result is `demo-out/index.html`.

A build on another machine may not be byte-identical.

## What is different from Excalidraw

- The mod, and the bar at the top with two sample drawings.
- The Chinese handwriting font is left out to keep the file small. Chinese, Japanese and Korean text uses a system font.
- No live collaboration, sharing links or AI features. Your drawing is not saved when you close the page, unless you export it.

Opened from disk with the network off, in Chrome at desktop and phone sizes, it ran with no errors and made no network requests. With 200 shapes falling it kept 60 frames per second on the Mac it was made on. Other browsers were not tested.

Excalidraw is MIT licensed. The licences of Excalidraw, its fonts and the bundled packages are at the end of the HTML file.
