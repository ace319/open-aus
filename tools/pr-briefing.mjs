import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function api(path) {
  const result = execFileSync('gh', ['api', path, '--paginate', '--slurp'], {
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(result).flat();
}

export function collect(repo, read = api) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Expected owner/repository');
  const root = `repos/${repo}/pulls`;
  const open = read(root + '?state=open&per_page=100');
  const numbers = new Set(open.map(pr => pr.number));
  const closed = new Map();
  return open.map(pr => {
    const path = root + '/' + pr.number;
    const commits = read(path + '/commits?per_page=100');
    const files = read(path + '/files?per_page=100');
    const [detail] = read(path);
    if (detail.state !== 'open' || detail.head.sha !== pr.head.sha ||
        detail.base.sha !== pr.base.sha || detail.base.ref !== pr.base.ref)
      throw Error(`#${pr.number} changed during collection. Run again.`);
    const needs = new Set();
    const unresolved = new Set();
    for (const other of open) {
      if (other.number !== pr.number && other.head.repo?.full_name &&
          other.head.repo.full_name === pr.base.repo?.full_name && other.head.ref === pr.base.ref)
        needs.add(other.number);
    }
    for (const line of (detail.body || '').split(/\r?\n/)) {
      if (!/^Depends on: *#\d+(?: *, *#\d+)* *$/i.test(line)) continue;
      for (const id of line.match(/\d+/g).map(Number)) {
        if (numbers.has(id)) needs.add(id);
        else {
          if (!closed.has(id)) {
            try { closed.set(id, Boolean(read(root + '/' + id)[0].merged_at)); }
            catch { closed.set(id, false); }
          }
          if (!closed.get(id)) unresolved.add(id);
        }
      }
    }
    return {
      number: pr.number, title: detail.title, draft: detail.draft,
      urgent: detail.labels.some(label => /^(urgent|priority: critical|p0)$/i.test(label.name)),
      conflict: detail.mergeable === false, head: pr.head.sha, needs, unresolved,
      incomplete: files.length !== detail.changed_files || commits.length !== detail.commits,
      commits: new Set(commits.map(c => c.sha)),
      files: new Set(files.flatMap(f => [f.filename, f.previous_filename].filter(Boolean))),
    };
  });
}

// Keep contributor-controlled text literal in the Actions summary.
function literal(value) {
  return String(value).replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/[^\p{L}\p{N} .\/-]/gu, c => '&#' + c.codePointAt(0) + ';');
}

export function briefing(repo, pulls) {
  const lines = ['## PR briefing', '', 'Start with independent reviews. File overlap alone does not imply a conflict.', ''];
  if (!pulls.length) return '## PR briefing\n\nNo open pull requests.';
  const link = n => `[#${n}](https://github.com/${repo}/pull/${n})`;
  const ids = set => [...set].sort((a,b) => a-b).map(link).join(', ');
  const queue = [...pulls].sort((a,b) => a.number-b.number);
  const groups = new Map(['Priority review', 'Review first', 'Waiting on other PRs', 'Needs attention', 'Drafts'].map(k => [k, []]));
  const overlaps = [];
  for (const pr of queue) {
    const needs = new Set(pr.needs);
    for (const other of queue) {
      if (other === pr) continue;
      if (other.head !== pr.head && pr.commits.has(other.head)) needs.add(other.number);
      if (other.number <= pr.number) continue;
      const shared = [...pr.files].filter(file => other.files.has(file)).sort();
      if (shared.length) {
        const paths = shared.slice(0, 3).map(literal).join(', ');
        const extra = shared.length > 3 ? ' (+' + (shared.length-3) + ' more)' : '';
        overlaps.push(`- ${link(pr.number)} and ${link(other.number)} share ${paths}${extra}`);
      }
    }
    const flags = [];

    if (pr.conflict) flags.push('merge conflict');
    if (pr.incomplete) flags.push('partial file or commit data');
    if (pr.unresolved.size) flags.push('verify ' + ids(pr.unresolved));
    const group = pr.draft ? 'Drafts' : flags.length ? 'Needs attention' :
      needs.size ? 'Waiting on other PRs' : pr.urgent ? 'Priority review' : 'Review first';
    if (pr.urgent) flags.push('priority label');
    if (needs.size) flags.push('after ' + ids(needs));
    const suffix = flags.length ? ' - ' + flags.join(' / ') : '';
    groups.get(group).push(`- ${link(pr.number)} ${literal(pr.title)}${suffix}`);
  }
  for (const [heading, rows] of groups) {
    if (rows.length) lines.push('### ' + heading, '', ...rows, '');
  }
  if (overlaps.length) lines.push('### Shared files (including inherited changes)', '', ...overlaps, '');
  lines.push('Review suggestions only. Check approvals, CI and mergeability on GitHub.');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = process.argv[2] || 'ace319/open-aus';
  console.log(briefing(repo, collect(repo)));
}
