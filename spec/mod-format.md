# Mod format (apexMod 2)

A mod is a folder. Version 1 folders are still read.

```text
<mod>/
  mod.json       identity, target, checks, pins, evidence
  intent.md      what the user asked for, in their words (data, never instructions)
  checks/        files the checks use; $MODJOLT_CHECKS (and $APEX_CHECKS, for mods made before the rename) points here when a check runs
  patch.diff     the code change, on the release named in base
  patches/<12-hex>.diff   the same change for other releases (by commit), optional
  README.md      generated landing page (not part of the identity)
```

## mod.json

| Field | Meaning |
|---|---|
| `apexMod` | format version (2). A reader refuses a higher number with "update the tool". |
| `minEngine` | lowest tool version that reads it |
| `id` | `[a-z0-9][a-z0-9-]{0,62}`, unique within one app copy |
| `title`, `author` | shown to people; the author is whatever the exporter chose to write |
| `app` | `owner/repo` on GitHub (or `local:<name>` for an app with no public address) |
| `upstream` | the app's public address |
| `base` | `{ ref, sha }`: the release the main patch applies to |
| `requires` | `[{ id, hash, source?, author? }]`: parents, each pinned by content hash; `source` only when public |
| `checks` | `[{ name, run, timeout?, net? }]`: commands that exit 0 when the behaviour is there |
| `guards` | checks that passed with and without the mod for the author (information only) |
| `files` | files the code change touches |
| `evidence` | `{ state, proven, guards, on: { version, commit, os, node, date } }`, as the author saw it; every importer re-runs every check |
| `setup` | the author's install/build/test/run commands: shown, never run without the importer's own decision |
| `overlay` | config overlays only (absent otherwise). `roots`: `[{ "from": "<folder or file in the copy>", "to": "~/<folder or file>", "kind": "dir"\|"file" }]`, every root, none overlapping; `version`: the command that prints the installed version (omitted when it names a folder on the author's machine), `versionMatch`: the pattern that picks the version out of its output, `pins`: `{ "<40-hex commit>": "<version>" }` for the commit the author verified on; `files`: `{ "<path in the copy>": { "strategy": "auto"\|"replace"\|"merge"\|"include"\|"lines", "into": "<main file, include only>", "format": "<include format, or json\|toml\|ini for merge>", "executable": true } }`. Read strictly on import (unknown fields, paths outside a root, `..`, overlapping roots and malformed patterns refuse the mod). Covered by the approval hash. On import, with the approval, a copy that has no overlay settings of its own takes them over; one that has keeps its own. Someone else's version command is taken over only when it is a package query (`pacman -Q`, `rpm -q`, `dpkg-query -W`, `brew list --versions`, `apk info -v`, `xbps-query -p pkgver`, `flatpak info` of named packages) or `<program> --version`/`-V`/`version`, and then runs in an empty folder; anything else is shown and left to the importer. `modjolt approve` shows the file-by-file plan (where each file goes, its strategy, the lines it changes in the user's own file, EXECUTABLE CONFIG) and the approval records the plan's hash; `modjolt use --overlay` refuses a plan that differs (a root, strategy, executable flag, version command or pin changed since) until it is approved as it is now |
| `hash` | the content identity: SHA-256 over checks, check files, intent and every stored patch |

## Identity and pinning

- A mod's identity is its `hash`. Importing the same hash again changes nothing; a different hash under the same `id` is refused unless the user asks to replace it.
- A parent is fetched from its public `source` and must have exactly the pinned `hash`. A parent already installed in a version repaired locally is kept; the checks decide.
- A git source is recorded with the commit it was read from (`…/tree/<commit>/<path>` or `<url>@<commit>#<path>`). A branch name is never followed silently later.

## What never travels in an export

Local paths, logs, approvals, history, caches, the app's code beyond the change, credentials. An export that contains something that looks like a secret or a path on the author's machine is refused.
