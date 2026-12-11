# Your first mod, step by step

This guide assumes you have never used git or ModJolt. You talk to Claude Code in plain words; it does the technical work, and it stops before anything from someone else runs, so that you can approve it yourself.

## What you need

- A Mac with Apple silicon (M1 or later). This release was tested on macOS 27 with Claude Code 2.1 and Node.js 22; other systems and agents are not part of this preview.
- **Claude Code**, installed and signed in. Check: open the Terminal app, type `claude` and press Return. If you see Claude Code's welcome screen, you are ready; type `/exit` to leave. Claude Code may have its own subscription or usage costs; ModJolt itself has none and needs no account or API key.
- **Node.js 20, 22 or 24.** Check: in Terminal, `node --version`. If it is missing or older, install the LTS version from https://nodejs.org. Node 25 and newer are not supported in this preview: they no longer include Corepack, which Excalidraw's setup uses.
- **git.** Check: `git --version`. If macOS offers to install the "command line developer tools", accept.
- **Google Chrome**, for the Excalidraw example: its checks open Excalidraw in a hidden Chrome window to confirm the grid is drawn.
- About **5 GB of free disk space** and a network connection for the Excalidraw example (a small tool like Prettier needs far less).
- **Only for private early access:** a GitHub account that has been given access to the ModJolt repositories, and the GitHub command-line tool signed in to it. In Terminal: `brew install gh` (or see https://cli.github.com), then `gh auth login` and follow the prompts. Claude Code uses it to download from the private links.

Plan on about 10 to 15 minutes the first time for Excalidraw, most of it waiting while Excalidraw downloads and builds.

## 1. Start Claude Code in a new folder

In Terminal:

```bash
mkdir -p ~/modjolt-trial && cd ~/modjolt-trial && claude
```

## 2. Paste the request

Paste the request from the [README](../README.md#try-it) and press Return. Claude Code asks your permission before it runs commands; read what it wants to run and allow it.

It will:

1. download ModJolt from its official GitHub release and check that the file is exactly the published one (its SHA-256),
2. install it for your user only (no password, nothing outside your home folder),
3. download Excalidraw into a new folder, `~/modjolt/excalidraw`, and install what it needs (a few minutes),
4. fetch the mod, and the mod it builds on, and **show you what they change**, then stop.

## 3. Approve it yourself, in your own Terminal window

The mods are someone else's code. Nothing of them runs until **you** approve them, and Claude Code cannot do that for you. Claude Code shows you a command like:

```bash
cd ~/modjolt/excalidraw && ~/.local/bin/modjolt approve
```

Open a **new** Terminal window (Terminal menu: Shell → New Window), paste that command there and press Return. It lists every file the mods change, every line they add and every command their checks run. Read it. If you are happy, type exactly what it asks you to type and press Return. If not, type anything else: nothing will have run.

## 4. Tell Claude Code you approved it

Go back to the Claude Code window and say "I approved it, please continue". It runs the mods' checks, installs and builds in the macOS sandbox (your home folder, other projects and the network closed; changes only inside the app copy), makes the customised copy the one you run, starts it and shows you the feature working. Excalidraw opens at http://localhost:3000; the grid options are in its menu.

## 5. Next time

Claude Code gives the customised app its own command (for Excalidraw: `excalidraw`). If Terminal says the command is not found, add ModJolt's folder to your PATH once:

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
```

then open a new Terminal window. To stop the app, press Control-C in the window where it runs.

## Make your own

In any app folder ModJolt made, ask Claude Code for what you want, in your own words: "Add a keyboard shortcut that toggles the dot grid", "Make the default font bigger". ModJolt keeps it as your own mod, with a check that proves it works.

## Change your mind

Ask Claude Code, in plain words:

- "Remove that mod" or "undo the last change": the app's code goes back; data the app stored stays.
- "Update Excalidraw to the newest version and keep my mods": it checks the mods again and keeps your working version if they cannot be verified.
- "Uninstall ModJolt": removes ModJolt, its Claude Code skill and the notes it wrote into your app folders, and lists what it keeps: your app copies in `~/modjolt`, and the app's own command (for example `excalidraw`) with the exact command to remove it.

## If you get stuck

Note where it stopped and what it said, in your own words. Do not send passwords, tokens or private files. A short description of the step and the message is enough.
