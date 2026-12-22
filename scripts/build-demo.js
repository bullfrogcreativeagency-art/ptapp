// Puts the real interface and the real rules in one page that runs in the browser, with made-up data and no server.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const strip = (s) => s.replace(/^import .*$/gm, '').replace(/^export /gm, '');
const scope = (names, src) => `const {${names}} = (() => {\n${strip(src)}\nreturn {${names}};\n})();`;

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>PT app demo</title>
<meta name="claude:search" content="A clickable demo of a white-label personal training app. Switch between gym owner, coach and client views to try meal plans, workout plans, steps, cardio and weekly weigh-ins. Each coach's app takes a different brand colour. Fitness coaching app prototype.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wdth,wght@75..100,400..700&display=swap">
<style>
${read('public/styles.css')}
.demo { background: light-dark(#17181a, #000); color: #fff; padding: 8px 16px }
.demo .in { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px }
.demo label { display: flex; align-items: center; gap: 10px; flex: 1 1 300px; max-width: 460px }
.demo label span { flex: none }
.demo select { background-color: #2b2d31; color: #fff; border-color: #6d7178; margin: 0; min-height: 44px }
.demo p { font-size: 14px }
.login { min-height: calc(100vh - 62px) }
</style></head><body>
<div class="demo"><div class="in"><label for="who"><span>View as</span><select id="who"></select></label><p>Demo with made-up people. Changes last until you reload.</p></div></div>
<div id="app"></div><dialog id="dlg" aria-labelledby="dlg-title"></dialog><div id="toast" role="status"></div>
<script type="module">
${strip(read('src/schema.js'))}
${scope('ApiError, addDays, mondayOf, weekdayOf, createCore', read('src/core.js'))}
${scope('memoryStore', read('src/store-memory.js'))}
${scope('seed', read('src/seed.js'))}
{
  const d = new Date(), today = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const rand = (k) => Array.from(crypto.getRandomValues(new Uint8Array(k)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  // Passwords here only guard made-up data in this tab. The real server uses scrypt.
  const demoCrypto = { hash: async (p) => 'demo:' + p, verify: async (p, s) => s === 'demo:' + p, token: () => rand(24), digest: async (t) => t, password: () => [rand(4), rand(4), rand(4)].join('-'), id: () => rand(12) };
  const start = async (saved) => {
    const store = memoryStore(saved?.db ?? {});
    if (!saved?.db) seed(store, { pass: null, today });
    const core = createCore({ store, crypto: demoCrypto });
    let token = null, uid = null;
    const who = document.getElementById('who');
    const list = () => {
      const brands = Object.fromEntries(store.find('coaches').map((c) => [c.id, c]));
      const roles = { owner: 'Gym owner', coach: 'Coach', client: 'Client' };
      const opts = store.find('users').filter((u) => u.active && (!u.coach_id || brands[u.coach_id].active));
      who.replaceChildren(...['owner', 'coach', 'client'].flatMap((r) => opts.filter((u) => u.role === r).map((u) => new Option(r === 'owner' ? roles[r] : roles[r] + ': ' + u.name + ', ' + brands[u.coach_id].brand, u.id))), new Option('Login screen', ''));
      who.value = uid ?? '';
    };
    window.PT_API = async (op, body) => {
      const r = await core.handle(op, structuredClone(body), token);
      if ('token' in r) { token = r.token; uid = r.token ? r.user.id : null; }
      const { token: _, ...data } = r; list(); return structuredClone(data);
    };
    const as = async (id) => {
      const brand = (c) => c && { slug: c.slug, brand: c.brand, tagline: c.tagline, color: c.color, logo: c.logo };
      const u = store.get('users', { id });
      if (!u) { token = uid = null; list(); return window.PT.setSession({ user: null, brand: brand(store.find('coaches')[0]) }); }
      token = await core.startSession(u); uid = id; list();
      await window.PT.setSession({ user: { id, role: u.role, name: u.name, email: u.email, mustChange: false }, brand: brand(store.get('coaches', { id: u.coach_id })) ?? null });
    };
    who.onchange = () => { const u = store.get('users', { id: Number(who.value) }); if (u?.must_change) store.update('users', u.id, { must_change: 0 }); return as(Number(who.value)); };
    const app = async () => {
${read('public/app.js').replace(/^/gm, '      ')}
    };
    await app();
    await as(saved?.uid ?? store.find('users').find((u) => u.name === 'Jess Okafor')?.id);
    window.claude?.hot?.snapshot(() => ({ uid, db: { ...store.data, sessions: [], users: store.data.users.map((u) => ({ ...u, pass: null })) } }));
  };
  if (window.claude?.hot?.ready) window.claude.hot.ready((s) => start(s)); else start(window.claude?.hot?.data);
}
</script></body></html>`;
mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('../dist/index.html', import.meta.url), html);
console.log('Wrote dist/index.html');
