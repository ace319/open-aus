import test from 'node:test';
import assert from 'node:assert/strict';
import { briefing, collect } from './pr-briefing.mjs';

const repo = 'owner/project';
function pull(number, changes = {}) {
  return {
    number, title: 'Change ' + number, state: 'open', labels: [],
    base: { ref: 'main', sha: 'base', repo: { full_name: repo } },
    head: { ref: 'branch' + number, sha: String(number), repo: { full_name: repo } },
    commits: 1, changed_files: 1, ...changes,
  };
}

function report(open, overrides = {}) {
  const data = { pulls: open };
  for (const pr of open) {
    data[pr.number] = [pr];
    data[pr.number + '/commits'] = [pr.head];
    data[pr.number + '/files'] = [{ filename: 'file' + pr.number }];
  }
  const read = path => {
    const key = path.split('?')[0].replace('repos/' + repo + '/', '').replace('pulls/', '');
    const rows = overrides[key] || data[key];
    if (!rows) throw Error('missing ' + key);
    return rows;
  };
  return briefing(repo, collect(repo, read));
}

test('orders stacked reviews and distinguishes ordinary file overlap', () => {
  const result = report([pull(8, { commits: 3 }), pull(7, { commits: 2 }), pull(6), pull(9)], {
    '8/commits': [6,7,8].map(n => pull(n).head),
    '7/commits': [pull(6).head, pull(7).head],
    '9/files': [{ filename: 'new', previous_filename: 'file6' }],
  });
  assert.match(result, /Review first[^]*Change 6[^]*Change 9[^]*Waiting on other PRs[^]*Change 7 - after \[#6\][^]*Change 8 - after \[#6\].*\[#7\]/);
  assert.match(result, /share file6/);
  assert.doesNotMatch(result, /merge conflict/);
});

test('uses the base branch and explicit dependencies, ignoring merged PRs', () => {
  const result = report([pull(1), pull(2, { base: pull(1).head }), pull(3, {
    body: 'Related #9\nDepends on: #2, #4, #5, #6',
  })], { 4: [{ merged_at: 'yesterday' }], 5: [{ merged_at: null }] });
  assert.match(result, /Change 2 - after \[#1\]/);
  assert.match(result, /Change 3 - verify \[#5\].*\[#6\].*after \[#2\]/);
  assert.doesNotMatch(result, /#4|#9/);
});

test('keeps drafts and conflicts out of priority review and escapes Markdown', () => {
  const labels = [{ name: 'urgent' }];
  const result = report([pull(1, { draft: true, labels }), pull(2, { mergeable: false, labels }),
    pull(3, { labels }), pull(4, { commits: 2, title: '[link](url)\n<img>' })]);
  assert.match(result, /Priority review[^]*Change 3[^]*Needs attention[^]*Change 2.*merge conflict[^]*partial file[^]*Drafts[^]*Change 1/);
  assert.doesNotMatch(result, /<img>|\[link\]/);
});

test('handles empty queues and rejects stale snapshots', () => {
  assert.match(report([]), /No open/);
  assert.throws(() => report([pull(1)], { 1: [pull(2)] }), /changed during collection/);
});
