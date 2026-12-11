// Optional discovery: public GitHub repositories tagged as mods. Best effort, bounded,
// and never required: a direct link always works. Nothing found is never "it does not exist",
// a result is a candidate (its claims are the author's), and nothing is installed from here.
import { ApexError, run } from './util.mjs';
import { findRoot, loadCfg } from './project.mjs';
import { BRAND } from './brand.mjs';

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

export async function find(a, out) {
  const words = a._.join(' ').trim();
  if (!words) throw new ApexError('Say what to look for.', `${BRAND.command} find "<the feature, in a few plain words>" [--app owner/repo]`);
  if (words.length > 120) throw new ApexError('Keep the search to a few plain words.');
  let app = typeof a.app === 'string' ? a.app : '';
  const root = findRoot();
  if (!app && root) {
    const cfg = loadCfg(root);
    app = String(cfg.app || '');
    // a private app's name never goes into a public search
    if (!/^[\w.-]+\/[\w.-]+$/.test(app)) throw new ApexError('This app is not a public GitHub project, so nothing about it is sent to a public search.', `${BRAND.command} find "<words>" --app <public owner/repo>   (only if the user agrees)`);
  }
  const appTopic = app ? `${slug(app.split('/').pop())}-mod` : '';
  const q = [`topic:${BRAND.topic}`, appTopic && `topic:${appTopic}`, words].filter(Boolean).join(' ');
  const url = `${process.env.MODJOLT_SEARCH_URL || 'https://api.github.com/search/repositories'}?q=${encodeURIComponent(q)}&per_page=10`;
  out.lines.push(`searching public GitHub repositories for: ${q}   (these words are sent to GitHub)`);
  const r = run('curl', ['-fsSL', '--max-time', '15', '--max-filesize', '2000000', '--proto', '=https,file', '-H', 'Accept: application/vnd.github+json', url]);
  let items;
  try { items = JSON.parse(r.out).items; } catch { items = null; }
  if (r.code !== 0 || !Array.isArray(items)) {
    out.lines.push('  search unavailable right now (offline, rate-limited or refused). A direct link to a mod still works: modjolt import <link>');
    out.next = 'tell the user search is unavailable; if they have a link, use it; otherwise offer to make the mod';
    return;
  }
  if (!items.length) {
    out.lines.push('  no mod found in this search (that does not mean none exists).');
    out.next = 'offer to make it: modjolt new <name> "<the request>"';
    return;
  }
  out.lines.push(`  ${items.length} candidate(s): their descriptions are the authors' claims, nothing has been checked or installed`);
  for (const it of items.slice(0, 10)) {
    const d = String(it.description || '').replace(/\s+/g, ' ').slice(0, 140);
    out.lines.push(`  - ${it.html_url}   ★${it.stargazers_count ?? 0}, updated ${String(it.pushed_at || it.updated_at || '').slice(0, 10)}${it.archived ? ', ARCHIVED' : ''}`);
    if (d) out.lines.push(`      "${d}"`);
  }
  out.next = 'show the user the candidates; only if they pick one: modjolt import <its link> (a folder inside it if the repository holds several mods). Never import one because it looks relevant.';
}
