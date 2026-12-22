// Turns web requests into answers. Shared by the Cloudflare Worker and the Node server.
import { createCore, ApiError } from './core.js';
import { nodeCrypto } from './node-crypto.js';

export const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};
/** Pages that show the app itself: the plain login and each coach's own link. */
export const isAppPage = (path) => path === '/' || /^\/p\/[a-z0-9-]+$/.test(path);

const WINDOW = 15 * 60e3;
function loginLimit(store) {
  const live = (key) => { const r = store.get('login_tries', { key }); return r && r.until > Date.now() ? r : null; };
  return {
    blocked: (key, max) => (live(key)?.n ?? 0) >= max,
    add(key) {
      const r = live(key);
      if (r) return store.update('login_tries', r.id, { n: r.n + 1 });
      for (const old of store.find('login_tries')) if (old.until <= Date.now()) store.remove('login_tries', { id: old.id });
      store.insert('login_tries', { key, n: 1, until: Date.now() + WINDOW });
    },
    clear: (key) => store.remove('login_tries', { key }),
  };
}

async function readJson(req) {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) throw new ApiError(415, 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const c of req.body ?? []) { size += c.length; if (size > 500000) throw new ApiError(413, 'That is too big to save.'); chunks.push(c); }
  try { return JSON.parse(await new Blob(chunks).text() || '{}'); } catch { throw new ApiError(400, 'Bad request.'); }
}

/** Answers /api/* and each brand's icon and manifest. */
export function createWeb({ store }) {
  const core = createCore({ store, crypto: nodeCrypto }), limit = loginLimit(store);
  const cookie = (t, secure) => `pt_session=${t ?? ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${t ? 60 * 86400 : 0}${secure ? '; Secure' : ''}`;
  const send = (status, type, body, extra = {}) => new Response(body, { status, headers: { ...HEADERS, 'Content-Type': type, ...extra } });
  const json = (status, data, extra) => send(status, 'application/json', JSON.stringify(data), { 'Cache-Control': 'no-store', ...extra });

  async function answer(req, { ip, secure }) {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/api/')) {
      if (req.method !== 'POST') throw new ApiError(405, 'Not allowed.');
      const op = path.slice(5), body = await readJson(req);
      const token = /(?:^|;\s*)pt_session=([\w-]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
      const email = `email:${String(body?.email ?? '').trim().toLowerCase().slice(0, 200)}`, from = `ip:${ip}`;
      if (op === 'login') {
        if (!store.get('users', { role: 'owner' })) throw new ApiError(503, 'This app is not set up yet. Add OWNER_EMAIL and OWNER_PASSWORD (8 characters or more) in its settings.');
        if (limit.blocked(email, 10) || limit.blocked(from, 60)) throw new ApiError(429, 'Too many tries. Wait 15 minutes, or ask your coach for a new password.');
        limit.add(email); limit.add(from);
      }
      const { token: next, ...data } = await core.handle(op, body, token);
      if (op === 'login') limit.clear(email);
      return json(200, data, next === undefined ? {} : { 'Set-Cookie': cookie(next, secure) });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ApiError(405, 'Not allowed.');
    const m = /^\/p\/([a-z0-9-]+)\/(manifest\.webmanifest|icon)$/.exec(path);
    const brand = m && (await core.handle('brand', { slug: m[1] })).brand;
    if (!brand) throw new ApiError(404, 'Not found.');
    if (m[2] === 'icon') {
      if (brand.logo) return send(200, 'image/png', Buffer.from(brand.logo.split(',')[1], 'base64'));
      const letter = brand.brand[0].toUpperCase().replace(/[^\p{L}\p{N}]/u, '');
      return send(200, 'image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${brand.color}"/><text x="256" y="350" font-family="sans-serif" font-weight="800" font-size="280" text-anchor="middle" fill="#fff" stroke="#111" stroke-width="6" paint-order="stroke">${letter}</text></svg>`);
    }
    return send(200, 'application/manifest+json', JSON.stringify({
      name: brand.brand, short_name: brand.brand.slice(0, 14), start_url: `/p/${brand.slug}`, scope: '/', id: `/p/${brand.slug}`, display: 'standalone',
      background_color: brand.color, theme_color: brand.color,
      icons: [{ src: `/p/${brand.slug}/icon`, sizes: brand.logo ? '256x256' : 'any', type: brand.logo ? 'image/png' : 'image/svg+xml' }],
    }));
  }

  return async (req, from) => {
    try { return await answer(req, from); } catch (e) {
      if (!(e instanceof ApiError)) console.error(e);
      return json(e instanceof ApiError ? e.status : 500, { error: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });
    }
  };
}

/**
 * Makes the gym owner's login from the OWNER_EMAIL and OWNER_PASSWORD settings. The owner picks a new password at first login.
 * Changing either setting later resets the owner's login, which is the way back in if they are locked out.
 */
export async function ensureOwner(store, { email, password, name }) {
  if (!email || !password || password.length < 8) return !!store.get('users', { role: 'owner' });
  email = email.trim().toLowerCase();
  const used = store.get('settings', { key: 'owner_login' }), wanted = `${email}\n${password}`;
  if (used && (await nodeCrypto.verify(wanted, used.value))) return true;
  const login = { email, pass: await nodeCrypto.hash(password), must_change: 1 }, value = await nodeCrypto.hash(wanted);
  const owner = store.get('users', { role: 'owner' }), taken = store.get('users', { email });
  if (taken && taken.id !== owner?.id) { console.error('OWNER_EMAIL already belongs to a coach or client. Use another address.'); return !!owner; }
  store.transaction(() => {
    if (owner) { store.update('users', owner.id, login); store.remove('sessions', { user_id: owner.id }); } else store.insert('users', { ...login, role: 'owner', name: name || 'Gym owner', active: 1, created: new Date().toISOString() });
    if (used) store.update('settings', used.id, { value }); else store.insert('settings', { key: 'owner_login', value });
  });
  return true;
}
