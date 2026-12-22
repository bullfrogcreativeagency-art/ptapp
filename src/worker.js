// Runs the app on Cloudflare. One Durable Object holds the whole database, so every change is saved in order.
import { DurableObject } from 'cloudflare:workers';
import { sqliteStore } from './store-sqlite.js';
import { createWeb, ensureOwner, isAppPage, HEADERS } from './web.js';

export class PtApp extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const store = sqliteStore({
        run: (sql, ...values) => ctx.storage.sql.exec(sql, ...values).toArray(),
        transaction: (fn) => ctx.storage.transactionSync(fn),
      });
      await ensureOwner(store, { email: env.OWNER_EMAIL, password: env.OWNER_PASSWORD, name: env.OWNER_NAME });
      this.web = createWeb({ store });
    });
  }
  fetch(req) {
    return this.web(req, { ip: req.headers.get('CF-Connecting-IP') ?? 'local', secure: new URL(req.url).protocol === 'https:' });
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/') || /^\/p\/[^/]+\/./.test(url.pathname)) return env.APP.getByName('main').fetch(req);
    // Everything else is a file from public/. Each coach's link opens the same page.
    const file = await env.ASSETS.fetch(isAppPage(url.pathname) ? new Request(new URL('/', url), req) : req);
    const res = new Response(file.body, file);
    for (const [k, v] of Object.entries(HEADERS)) res.headers.set(k, v);
    return res;
  },
};
