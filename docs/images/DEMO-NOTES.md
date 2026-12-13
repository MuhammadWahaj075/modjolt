# How the demos were made

## The homepage story (`docs/brand/landing/make-keep-share.gif`, about 36 seconds)

A slideshow assembled from real material, made by `positioning.py`:

- **Cover and scenes 1, 3 and 5:** screenshots of Excalidraw v0.18.1 (commit `a2ec2889`) from the dot-grid (`fe5864c`) and isometric-grid (`1c8e343`) mods' verification runs, cropped. The cube is a test drawing.
- **Scene 2:** the request as recorded in the dot-grid mod's `intent.md` (Excalidraw issue #6773), set as text. It is not a recording of a chat.
- **Scene 4:** the mod's live GitHub page, pinned to commit `1c8e343`, cropped to its file list.
- **Scene 6:** the pinned link and an excerpt of the copy-paste request on the mod's page.
- **Scene 7:** historical. On 2026-12-11 both mods moved from Excalidraw 0.18.0 to 0.18.1 (the release that fixes GHSA-39h7-pwv7-rc3x) with ModJolt 0.3.0-rc.19. Their checks (`dots-drawn`, `lines-unchanged`, `iso-drawn`, `square-dots-unchanged`) were not changed and passed again; the patches carried over without repair. New pinned versions were published and the 0.18.0 links still resolve.
- **Not shown:** approvals. A real user approves someone else's mod in their own Terminal. The mods' authors, "Frankie" and "Hana", are simulated personas.

## The earlier Excalidraw recording (`docs/images/modjolt-excalidraw-demo.gif`)

- **App:** Excalidraw v0.18.1 (commit `a2ec2889`), with the dot-grid mod (`fe5864c`) and the isometric-grid mod built on it (`1c8e343`).
- **ModJolt:** 0.3.0-rc.19. The mods were imported, checked and activated by ModJolt; the recording shows the copy in use, started by the user's own `excalidraw` command (the activated, sealed build, not a test build).
- **Approval:** simulated by the operator for this recording. A real user approves in their own Terminal.
- **Recording:** a scripted browser draws the sketch and switches the grid from Excalidraw's own menu: none, grid lines, dot grid, isometric grid. Pauses longer than 1.5 seconds are shortened; nothing else is edited.
