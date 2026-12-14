#!/bin/sh
# Copies the authoritative catalog (written by its single maintainer) into this release, so
# `modjolt find` and `modjolt import` know the published mods offline.
#   sh scripts/sync-catalog.sh <path to catalog.json>
set -eu
cd "$(dirname "$0")/.."
SRC="${1:?usage: sh scripts/sync-catalog.sh <path to catalog.json>}"
node -e '
const fs = require("fs");
const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (d.format !== 1 || !Array.isArray(d.mods)) throw new Error("not a ModJolt catalog (format 1 with mods)");
for (const m of d.mods) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(m.id || "") || !/^[\w.-]+\/[\w.-]+$/.test(m.repo || "") || typeof m.path !== "string" || !Array.isArray(m.pins)) throw new Error(`bad entry: ${m.id}`);
  for (const p of m.pins) if (!/^[0-9a-f]{40}$/.test(p.commit || "")) throw new Error(`${m.id}: a pin is not a full commit`);
}
' "$SRC"
cp "$SRC" catalog.json.tmp && mv catalog.json.tmp catalog.json
echo "✓ catalog.json ($(node -p 'require("./catalog.json").mods.length') mods, updated $(node -p 'require("./catalog.json").updated'))"
