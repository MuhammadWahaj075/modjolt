// Everything a user or a generated document sees of the product's name, command and home, in one
// place. The on-disk format (the `.apex/` project folder, mod.json "apexMod", approval records)
// keeps its names: existing projects, pinned mods and approvals depend on them. Versions before
// the rename installed an `apex` command and an `apex-mods` skill; those are recognised by their
// marks and migrated, never assumed.

export const BRAND = {
  product: 'ModJolt',
  category: 'Vibe Modding',
  tagline: "Don't rebuild it. Make it yours.",
  command: 'modjolt',
  skill: 'modjolt',             // Claude Code skill name
  topic: 'vibe-modding',        // GitHub topic for discovery
  formatTopic: 'modjolt-mod',   // GitHub topic naming the mod format
  releaseRepo: process.env.MODJOLT_RELEASE_REPO || 'modjolt/modjolt', // the official releases: https://github.com/modjolt/modjolt
};

export const releaseHome = () => process.env.MODJOLT_RELEASE_URL || (BRAND.releaseRepo ? `https://github.com/${BRAND.releaseRepo}` : '<the official release page, once published>');

// The official release a generated mod page names: the one whose tool made the export. Read from the
// tool's own package.json, never from anything a mod author writes.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const VERSION = (() => { try { return JSON.parse(fs.readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')).version || ''; } catch { return ''; } })();
export const releaseRepo = () => BRAND.releaseRepo || '';
export const officialTag = () => (/^\d+\.\d+\.\d+(-rc\.\d+)?$/.test(VERSION) ? `v${VERSION}` : '');

/** The command a person types in their own terminal (an approval): the full path when the agent's
 * `modjolt` is not on their PATH (a Claude Code plugin install sets MODJOLT_INVOKE in bin/modjolt). */
export const userCommand = () => process.env.MODJOLT_INVOKE || process.env.APEX_INVOKE || BRAND.command;
