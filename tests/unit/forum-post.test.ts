import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORUM_THREADS, composePost, markPosted, parseReplyArgs, postLink, readPending, splitThanks } from '../../scripts/lib/forum-post';

// #100: changelog updates go to both registry threads, and recording them must not disturb
// older sections.

const CHANGELOG = [
  '# Changelog',
  '',
  '---',
  '',
  '## [Unreleased]',
  '',
  '- **Fixed:** new thing (#99)',
  '',
  '- **Added:** other thing (#98)',
  '',
  '## [2026-11-20] https://g80.bimmerpost.com/forums/showpost.php?p=1 (posted by hand)',
  '',
  '- **Added:** old thing (#96)',
  '',
  '---',
  '',
  '## [2026-09-01] older',
  '',
  '- something',
  '',
].join('\n');

test('both registry threads are configured, each with a reply anchor', () => {
  assert.deepEqual(FORUM_THREADS.map((t) => t.id), ['2237372', '2229924']);
  for (const t of FORUM_THREADS) assert.match(t.anchorPost, /^\d+$/);
});

test('readPending returns only the [Unreleased] entries', () => {
  assert.equal(readPending(CHANGELOG), '- **Fixed:** new thing (#99)\n\n- **Added:** other thing (#98)');
  assert.equal(readPending(CHANGELOG.replace(/- \*\*Fixed[\s\S]*?\(#98\)\n/, '')), '');
});

test('postLink turns a redirect URL into a showpost link', () => {
  assert.equal(
    postLink('https://g80.bimmerpost.com/forums/showthread.php?p=33078404#post33078404'),
    'https://g80.bimmerpost.com/forums/showpost.php?p=33078404',
  );
  assert.equal(postLink('https://g80.bimmerpost.com/forums/showthread.php?t=2229924'), 'https://g80.bimmerpost.com/forums/showthread.php?t=2229924');
});

test('markPosted puts a dated heading with every thread link under [Unreleased] and leaves history alone', () => {
  const out = markPosted(CHANGELOG, '2026-11-21', [
    { threadId: '2237372', url: 'https://g80.bimmerpost.com/forums/showpost.php?p=10' },
    { threadId: '2229924', url: 'https://g80.bimmerpost.com/forums/showpost.php?p=11' },
  ]);
  assert.equal(readPending(out), '');
  assert.ok(
    out.includes(
      '## [Unreleased]\n\n## [2026-11-21] https://g80.bimmerpost.com/forums/showpost.php?p=10 (thread 2237372); https://g80.bimmerpost.com/forums/showpost.php?p=11 (thread 2229924)\n\n- **Fixed:** new thing (#99)\n\n- **Added:** other thing (#98)\n\n## [2026-11-20]',
    ),
    out,
  );
  // Everything from the previous dated section on is byte-for-byte unchanged.
  const tail = CHANGELOG.slice(CHANGELOG.indexOf('## [2026-11-20]'));
  assert.ok(out.endsWith(tail));
});

// #102: a post reads as a formal changelog: title, the changes between rules, who to thank,
// a link to the site, and a sign-off. No "automation" footer.

test('splitThanks takes the Thanks line out of the entries', () => {
  const pending = '- **Fixed:** new thing (#99)\n\nThanks: jkkh\n\n- **Added:** other thing (#98)';
  assert.deepEqual(splitThanks(pending), {
    entries: '- **Fixed:** new thing (#99)\n\n- **Added:** other thing (#98)',
    thanks: 'jkkh',
  });
  assert.deepEqual(splitThanks('- **Fixed:** new thing (#99)'), { entries: '- **Fixed:** new thing (#99)', thanks: null });
  assert.deepEqual(splitThanks('- **Fixed:** x\nThanks:   '), { entries: '- **Fixed:** x', thanks: null });
});

test('composePost lays out the formal changelog with the thanks line and sign-off', () => {
  const post = composePost('[LIST]\n[*]Fixed: X\n[*]Added: Y\n[/LIST]', 'jkkh');
  assert.equal(
    post,
    [
      '[B]Changelog for [URL=https://mcolors.geektechlive.com]mcolors.geektechlive.com[/URL][/B]',
      '-------------------',
      '[LIST]\n[*]Fixed: X\n[*]Added: Y\n[/LIST]',
      '-------------------',
      'Thanks to jkkh for noting the issues.',
      'Check out [URL=https://mcolors.geektechlive.com]mcolors.geektechlive.com[/URL] to see the updates!',
      '',
      'Thanks,',
      'geektechlive',
    ].join('\n'),
  );
  assert.doesNotMatch(post, /automation/i);
});

test('composePost refuses a post with no one to thank', () => {
  assert.throws(() => composePost('[LIST]\n[*]Fixed: X\n[/LIST]', null), /Thanks:/);
  assert.throws(() => composePost('[LIST]\n[*]Fixed: X\n[/LIST]', '  '), /Thanks:/);
});

test('markPosted keeps the Thanks line with the entries it credits', () => {
  const withThanks = CHANGELOG.replace('- **Added:** other thing (#98)\n', '- **Added:** other thing (#98)\n\nThanks: jkkh\n');
  const out = markPosted(withThanks, '2026-11-29', [{ threadId: '2237372', url: 'u' }]);
  assert.ok(out.includes('(#98)\n\nThanks: jkkh\n\n## [2026-11-20]'), out);
});

// #103: a one-off reply (a reviewed message) goes to exactly one registry thread.
test('parseReplyArgs picks the reply file and a configured thread, or nothing', () => {
  assert.equal(parseReplyArgs(['--dry-run']), null);
  assert.deepEqual(parseReplyArgs(['--reply', 'msg.txt', '--thread', '2229924', '--dry-run']), {
    file: 'msg.txt',
    thread: FORUM_THREADS[1],
  });
  assert.throws(() => parseReplyArgs(['--reply', 'msg.txt']), /--thread/);
  assert.throws(() => parseReplyArgs(['--reply', 'msg.txt', '--thread', '123']), /not a registry thread/);
  assert.throws(() => parseReplyArgs(['--reply', '--thread', '2229924']), /--reply/);
});

test('markPosted notes a thread that failed, and refuses when nothing is pending', () => {
  const out = markPosted(CHANGELOG, '2026-11-21', [
    { threadId: '2237372', url: 'https://g80.bimmerpost.com/forums/showpost.php?p=10' },
  ], ['2229924']);
  assert.ok(out.includes('(thread 2237372); NOT posted to thread 2229924\n'), out);
  const empty = CHANGELOG.replace(/- \*\*Fixed[\s\S]*?\(#98\)\n/, '');
  assert.throws(() => markPosted(empty, '2026-11-21', []), /nothing pending/);
});
