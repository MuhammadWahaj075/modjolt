#!/usr/bin/env node
// Release consistency (F-C011): the onboarding a release ships cannot point at another product, version or hash.
// Run by scripts/release.sh before building and by test/plugin.test.mjs. Exits 1 with every problem found.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { return null; } };
const version = JSON.parse(read('package.json')).version;
const CANON = '/plugin install modjolt --marketplace modjolt/modjolt';
// what users are told to do: the landing page, the guide, the skill, the plugin's own files
const ONBOARDING = ['README.md', 'docs/QUICKSTART.md', 'skill/SKILL.md', 'skills/modjolt/SKILL.md',
  ...(fs.existsSync(path.join(ROOT, 'commands')) ? fs.readdirSync(path.join(ROOT, 'commands')).map((f) => `commands/${f}`) : [])];
const problems = [];
const bad = (f, why) => problems.push(`${f}: ${why}`);

for (const f of ['README.md', 'docs/QUICKSTART.md']) if (!(read(f) || '').includes(CANON)) bad(f, `does not give the one install command: ${CANON}`);
for (const f of ONBOARDING) {
  const s = read(f);
  if (s === null) continue;
  const lines = s.split('\n');
  lines.forEach((l, i) => {
    const at = `${f}:${i + 1}`;
    if (/--marketplace\s+modjolt\/plugin\b|marketplace add modjolt\/plugin\b/.test(l)) bad(at, 'installs from modjolt/plugin (a compatibility copy, not an install path)');
    if (/\b[0-9a-f]{64}\b/.test(l)) bad(at, 'a SHA-256 in onboarding text (use the release\'s own .sha256 file and gh attestations; never a copied hash)');
    for (const m of l.matchAll(/releases\/tag\/v([0-9][\w.-]*)|gh release verify(?:-asset)?\s+v([0-9][\w.-]*)|modjolt-([0-9][\w.-]*?)\.tar\.gz|installs ModJolt ([0-9][\w.-]*)/g)) {
      const v = (m[1] || m[2] || m[3] || m[4]).replace(/\.$/, '');
      if (v !== version) bad(at, `names ModJolt ${v}, but this release is ${version} (prefer releases/latest and the release's own files)`);
    }
  });
}
const plugin = JSON.parse(read('.claude-plugin/plugin.json') || '{}');
if (plugin.name !== 'modjolt') bad('.claude-plugin/plugin.json', 'plugin name is not modjolt');
if (plugin.version !== version) bad('.claude-plugin/plugin.json', `version ${plugin.version} is not package.json's ${version}`);
const market = JSON.parse(read('.claude-plugin/marketplace.json') || '{}');
const entry = (market.plugins || []).filter((p) => p.name === 'modjolt');
if (market.name !== 'modjolt' || entry.length !== 1) bad('.claude-plugin/marketplace.json', 'must be marketplace "modjolt" with exactly one plugin "modjolt"');
if (fs.existsSync(path.join(ROOT, 'skills')) && fs.readdirSync(path.join(ROOT, 'skills')).length !== 1) bad('skills/', 'more than one skill ships with the plugin');

if (problems.length) { console.error(`✗ release docs are not consistent with ${version}:\n  ${problems.join('\n  ')}`); process.exit(1); }
console.log(`✓ release docs consistent with ${version}`);
