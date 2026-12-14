#!/bin/sh
# The Claude Code plugin's copies of what the engine already holds: skills/modjolt/SKILL.md from
# skill/SKILL.md (the command is `modjolt`: the plugin puts bin/modjolt on Claude Code's PATH) and the
# version in .claude-plugin/plugin.json from package.json.
#   sh scripts/gen-plugin.sh           write them
#   sh scripts/gen-plugin.sh --check   only check that they are current (exit 1 if not)
set -eu
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
sed 's/{{APEX}}/modjolt/g' skill/SKILL.md > "$TMP/SKILL.md"
node -e 'const fs=require("fs");const p=JSON.parse(fs.readFileSync(".claude-plugin/plugin.json","utf8"));p.version=require("./package.json").version;process.stdout.write(JSON.stringify(p,null,2)+"\n")' > "$TMP/plugin.json"
if [ "${1:-}" = "--check" ]; then
  cmp -s "$TMP/SKILL.md" skills/modjolt/SKILL.md || { echo "✗ skills/modjolt/SKILL.md is stale: sh scripts/gen-plugin.sh" >&2; exit 1; }
  cmp -s "$TMP/plugin.json" .claude-plugin/plugin.json || { echo "✗ .claude-plugin/plugin.json is stale (version): sh scripts/gen-plugin.sh" >&2; exit 1; }
  echo "✓ plugin files are current"
  exit 0
fi
mkdir -p skills/modjolt
cp "$TMP/SKILL.md" skills/modjolt/SKILL.md
cp "$TMP/plugin.json" .claude-plugin/plugin.json
echo "✓ skills/modjolt/SKILL.md and .claude-plugin/plugin.json"
