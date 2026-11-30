// Pure helpers for scripts/post-to-bimmerpost.ts (#100): which threads get each update, and how
// CHANGELOG.md records the posts. No I/O, so the changelog rewrite is unit-tested.

export interface ForumThread {
  id: string;
  /** A post in the thread; vBulletin's reply form is fetched through it. */
  anchorPost: string;
  name: string;
}

/** Every changelog update goes to both registry threads, in this order. */
export const FORUM_THREADS: readonly ForumThread[] = [
  { id: '2237372', anchorPost: '32758986', name: 'M-Color Individual Registry Site' },
  { id: '2229924', anchorPost: '33076941', name: 'MY27 G8X Individual Registry' },
];

export interface PostedThread {
  threadId: string;
  url: string;
}

const UNRELEASED = /## \[Unreleased\][^\n]*\n([\s\S]*?)(?=\n## |\n---|$)/;

/** The entries under [Unreleased], up to the next heading or separator. */
export function readPending(changelog: string): string {
  return changelog.match(UNRELEASED)?.[1].trim() ?? '';
}

const THANKS_LINE = /^Thanks:[ \t]*(.*)$/m;

/**
 * Splits the `Thanks: <names>` line (who reported the issues) out of the pending entries
 * (#102). The line stays in CHANGELOG.md so the history records who was credited.
 */
export function splitThanks(pending: string): { entries: string; thanks: string | null } {
  const match = pending.match(THANKS_LINE);
  if (!match) return { entries: pending, thanks: null };
  const entries = pending.replace(THANKS_LINE, '').replace(/\n{3,}/g, '\n\n').trim();
  return { entries, thanks: match[1].trim() || null };
}

const SITE_LINK = '[URL=https://mcolors.geektechlive.com]mcolors.geektechlive.com[/URL]';
const RULE = '-------------------';

/** The forum post: a formal changelog with a thanks line and the owner's sign-off (#102). */
export function composePost(entriesBBCode: string, thanks: string | null): string {
  const who = thanks?.trim();
  if (!who) throw new Error('Add a "Thanks: <names>" line under [Unreleased] in CHANGELOG.md: who noted these issues?');
  return [
    `[B]Changelog for ${SITE_LINK}[/B]`,
    RULE,
    entriesBBCode,
    RULE,
    `Thanks to ${who} for noting the issues.`,
    `Check out ${SITE_LINK} to see the updates!`,
    '',
    'Thanks,',
    'geektechlive',
  ].join('\n');
}

/**
 * `--reply <file> --thread <id>`: a one-off, already reviewed message for one registry thread
 * (#103). Null when the script should post the changelog instead.
 */
export function parseReplyArgs(argv: readonly string[]): { file: string; thread: ForumThread } | null {
  const at = argv.indexOf('--reply');
  if (at === -1) return null;
  const file = argv[at + 1];
  if (!file || file.startsWith('--')) throw new Error('--reply needs a message file');
  const t = argv.indexOf('--thread');
  const id = t === -1 ? undefined : argv[t + 1];
  if (!id || id.startsWith('--')) throw new Error('--reply needs --thread <id>');
  const thread = FORUM_THREADS.find((x) => x.id === id);
  if (!thread) throw new Error(`${id} is not a registry thread (${FORUM_THREADS.map((x) => x.id).join(', ')})`);
  return { file, thread };
}

/** vBulletin redirects to showthread.php?p=N#postN; the changelog keeps showpost.php?p=N. */
export function postLink(url: string): string {
  const p = url.match(/[?&]p=(\d+)/)?.[1];
  return p ? `https://g80.bimmerpost.com/forums/showpost.php?p=${p}` : url;
}

/**
 * Moves the pending entries under a new dated heading that links every post, leaving
 * [Unreleased] empty and every older section untouched. `failed` names threads the update
 * did not reach, so a partial post is visible in the record.
 */
export function markPosted(
  changelog: string,
  date: string,
  posted: readonly PostedThread[],
  failed: readonly string[] = [],
): string {
  const pending = readPending(changelog);
  if (!pending) throw new Error('markPosted: nothing pending under [Unreleased]');
  const links = [
    ...posted.map((p) => `${p.url} (thread ${p.threadId})`),
    ...failed.map((id) => `NOT posted to thread ${id}`),
  ].join('; ');
  return changelog.replace(UNRELEASED, `## [Unreleased]\n\n## [${date}] ${links}\n\n${pending}\n`);
}
