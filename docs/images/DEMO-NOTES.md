# How the demo was made

- **App:** Excalidraw v0.18.1 (commit `a2ec2889`, the release that fixes GHSA-39h7-pwv7-rc3x), with the dot-grid mod (`fe5864c`) and the isometric-grid mod built on it (`1c8e343`).
- **ModJolt:** 0.3.0-rc.19. The mods were imported, checked and activated by ModJolt; the recording shows the copy in use, started by the user's own `excalidraw` command (the activated, sealed build, not a test build).
- **Approval:** simulated by the operator for this recording. A real user approves in their own Terminal.
- **Recording:** a scripted browser draws the sketch and switches the grid from Excalidraw's own menu: none, grid lines, dot grid, isometric grid. Pauses longer than 1.5 seconds are shortened; nothing else is edited.
- **Personas:** "Frankie" and "Hana", the mods' authors, are simulated personas.
