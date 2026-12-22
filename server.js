import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sqliteStore } from './src/store-sqlite.js';
import { createCore, ApiError } from './src/core.js';
import { nodeCrypto } from './src/node-crypto.js';

const root = dirname(fileURLToPath(import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };
const FILES = Object.fromEntries(['index.html', 'app.js', 'styles.css'].map((f) => [f, readFileSync(join(root, 'public', f))]));
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

function limiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => { for (const [k, v] of hits) if (v.until < Date.now()) hits.delete(k); }, windowMs).unref();
  return {
    blocked: (k) => { const h = hits.get(k); return !!h && h.until > Date.now() && h.n >= max; },
    add: (k) => { const h = hits.get(k); if (h && h.until > Date.now()) h.n++; else hits.set(k, { n: 1, until: Date.now() + windowMs }); },
    clear: (k) => hits.delete(k),
  };
}

async function readJson(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new ApiError(415, 'Send JSON.');
  const parts = [];
  let size = 0;
  for await (const p of req) { size += p.length; if (size > 500000) throw new ApiError(413, 'That is too big to save.'); parts.push(p); }
  try { return JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { throw new ApiError(400, 'Bad request.'); }
}

export function createApp({ store, secure = false, trustProxy = false }) {
  const core = createCore({ store, crypto: nodeCrypto });
  const byEmail = limiter(10, 15 * 60e3), byIp = limiter(60, 15 * 60e3);
  const cookie = (t) => `pt_session=${t ?? ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${t ? 60 * 86400 : 0}${secure ? '; Secure' : ''}`;

  return createServer(async (req, res) => {
    const send = (status, type, body, extra = {}) => { res.writeHead(status, { ...HEADERS, 'Content-Type': type, ...extra }); res.end(body); };
    const json = (status, data, extra) => send(status, 'application/json', JSON.stringify(data), { 'Cache-Control': 'no-store', ...extra });
    try {
      const path = new URL(req.url, 'http://x').pathname;
      if (path === '/health') return send(200, 'text/plain', 'ok');

      if (path.startsWith('/api/')) {
        if (req.method !== 'POST') throw new ApiError(405, 'Not allowed.');
        const op = path.slice(5), body = await readJson(req);
        const token = /(?:^|;\s*)pt_session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
        const ip = (trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) || req.socket.remoteAddress;
        const email = String(body?.email ?? '').trim().toLowerCase();
        if (op === 'login') {
          if (byEmail.blocked(email) || byIp.blocked(ip)) throw new ApiError(429, 'Too many tries. Wait 15 minutes, or ask your coach for a new password.');
          byEmail.add(email); byIp.add(ip);
        }
        const { token: next, ...data } = await core.handle(op, body, token);
        if (op === 'login') byEmail.clear(email);
        return json(200, data, next === undefined ? {} : { 'Set-Cookie': cookie(next) });
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') throw new ApiError(405, 'Not allowed.');
      const file = path.slice(1);
      if (file !== 'index.html' && Object.hasOwn(FILES, file)) return send(200, TYPES[file.split('.').pop()], FILES[file], { 'Cache-Control': 'no-cache' });

      const m = /^\/p\/([a-z0-9-]+)(\/manifest\.webmanifest|\/icon)?$/.exec(path);
      if (m?.[2]) {
        const { brand } = await core.handle('brand', { slug: m[1] });
        if (!brand) throw new ApiError(404, 'Not found.');
        if (m[2] === '/icon') {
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
      if (path === '/' || m) return send(200, TYPES.html, FILES['index.html'], { 'Cache-Control': 'no-cache' });
      throw new ApiError(404, 'Not found.');
    } catch (e) {
      if (!(e instanceof ApiError)) console.error(e);
      if (!res.headersSent) json(e.status ?? 500, { error: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });
      else res.end();
    }
  });
}

/** First start only: make the gym owner's login. */
export async function ensureOwner(store, { email, password, name }) {
  if (store.get('users', { role: 'owner' })) return null;
  if (!email) throw new Error('Set OWNER_EMAIL (and OWNER_PASSWORD) for the first start, so the gym owner has a login.');
  const pw = password || nodeCrypto.password();
  store.insert('users', { role: 'owner', name: name || 'Gym owner', email: email.trim().toLowerCase(), pass: await nodeCrypto.hash(pw), must_change: password ? 0 : 1, active: 1, created: new Date().toISOString() });
  return password ? null : pw;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env, file = env.DATABASE_FILE || join(root, 'data', 'pt.db');
  mkdirSync(dirname(file), { recursive: true });
  const store = sqliteStore(file);
  const made = await ensureOwner(store, { email: env.OWNER_EMAIL, password: env.OWNER_PASSWORD, name: env.OWNER_NAME });
  if (made) console.log(`Owner login: ${env.OWNER_EMAIL} / ${made} (you choose a new password when you log in)`);
  const port = Number(env.PORT) || 3000;
  createApp({ store, secure: env.NODE_ENV === 'production', trustProxy: env.TRUST_PROXY === '1' }).listen(port, () => console.log(`Running on http://localhost:${port}`));
}
