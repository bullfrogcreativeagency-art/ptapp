// Runs the app on an ordinary server with Node, instead of Cloudflare.
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { fileStore } from './src/store-node.js';
import { createWeb, ensureOwner, isAppPage, HEADERS } from './src/web.js';

const root = dirname(fileURLToPath(import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };
const FILES = Object.fromEntries(['index.html', 'app.js', 'styles.css'].map((f) => ['/' + f, readFileSync(join(root, 'public', f))]));

export function createApp({ store, secure = false, trustProxy = false }) {
  const web = createWeb({ store });
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://x').pathname, file = isAppPage(path) ? '/index.html' : path;
      if (path === '/health') return res.end('ok');
      if ((req.method === 'GET' || req.method === 'HEAD') && Object.hasOwn(FILES, file)) {
        res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[file.split('.').pop()], 'Cache-Control': 'no-cache' });
        return res.end(FILES[file]);
      }
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req);
      const headers = Object.entries(req.headers).filter(([, v]) => typeof v === 'string');
      const ip = (trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) || req.socket.remoteAddress;
      const r = await web(new Request(new URL(path, 'http://x'), { method: req.method, headers, body, duplex: 'half' }), { ip, secure });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      console.error(e);
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env, file = env.DATABASE_FILE || join(root, 'data', 'pt.db');
  mkdirSync(dirname(file), { recursive: true });
  const store = fileStore(file);
  const ready = await ensureOwner(store, { email: env.OWNER_EMAIL, password: env.OWNER_PASSWORD, name: env.OWNER_NAME });
  if (!ready) console.log('Nobody can log in yet: set OWNER_EMAIL and OWNER_PASSWORD (8 characters or more), then start again.');
  const port = Number(env.PORT) || 3000;
  createApp({ store, secure: env.NODE_ENV === 'production', trustProxy: env.TRUST_PROXY === '1' }).listen(port, () => console.log(`Running on http://localhost:${port}`));
}
