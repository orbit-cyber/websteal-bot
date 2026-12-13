// Everything the bot and dashboard know about websteal.top.
// The site is a single-page app served from websteal.top; its accounts and
// leaderboards live on a small API (WEBSTEAL_API), which allows other origins.

const SITE = 'https://websteal.top';
const API_BASE = (process.env.WEBSTEAL_API ?? 'https://websteal-app.onrender.com').replace(/\/+$/, '');

export const site = SITE;

export const links = {
  home: `${SITE}/#/home`,
  discover: `${SITE}/#/discover`,
  rising: `${SITE}/#/rising`,
  leaderboards: `${SITE}/#/top`,
  create: `${SITE}/#/create`,
  avatar: `${SITE}/#/avatar`,
  arcade: `${SITE}/#/arcade`,
  bux: `${SITE}/#/bux`,
  friends: `${SITE}/#/friends`,
  world: (id) => `${SITE}/#/play/${encodeURIComponent(id)}`,
  profile: (handle) => `${SITE}/#/profile/${encodeURIComponent(handle)}`,
  game: (key) => `${SITE}/#/arcade/${key}`,
};

export const arcadeGames = [
  { key: 'snake', name: 'Snake', blurb: 'Eat, grow, and do not bite yourself.' },
  { key: 'brickout', name: 'Brickout', blurb: 'Bounce a ball and clear every brick.' },
  { key: 'flyer', name: 'Cave Flyer', blurb: 'Thread a cave at full speed.' },
  { key: 'pacman', name: 'Pac-Man', blurb: 'Clear the maze, dodge the ghosts.' },
  { key: 'invaders', name: 'Space Invaders', blurb: 'Hold the line against the swarm.' },
  { key: 'pong', name: 'Pong', blurb: 'The original rally, against the bot.' },
  { key: 'tetris', name: 'Tetris', blurb: 'Stack the blocks, keep the lines clear.' },
];

const cache = new Map();

async function fetchJson(pathname, ttlMs = 60_000) {
  const hit = cache.get(pathname);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data;

  const res = await fetch(`${API_BASE}${pathname}`, {
    headers: { accept: 'application/json' },
    // The API sleeps when no one is on the site, so its first answer can be slow.
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`websteal API ${pathname} answered ${res.status}`);

  const data = await res.json();
  cache.set(pathname, { at: Date.now(), data });
  return data;
}

// /api/top is public: { richest, longest, worlds }
export async function getTop() {
  const data = await fetchJson('/api/top');
  return {
    richest: Array.isArray(data.richest) ? data.richest : [],
    longest: Array.isArray(data.longest) ? data.longest : [],
    worlds: Array.isArray(data.worlds) ? data.worlds : [],
  };
}

// /api/profile/<handle> is public; an unknown handle answers 404.
export async function getProfile(handle) {
  const clean = String(handle ?? '').trim().replace(/^@/, '');
  if (!clean) return null;

  try {
    const data = await fetchJson(`/api/profile/${encodeURIComponent(clean)}`, 30_000);
    return data.profile ?? null;
  } catch (err) {
    if (/answered 404/.test(err.message)) return null;
    throw err;
  }
}
