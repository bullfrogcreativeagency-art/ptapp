// The whole interface: login, gym owner, coach and client screens.
// window.PT_API is set only by the demo, which runs the same rules in the browser.
const call = window.PT_API ?? (async (op, body) => {
  let r;
  try { r = await fetch('/api/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('No connection. Check your internet and try again.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: r.status });
  return data;
});
const api = (op, body = {}) => call(op, { today: today(), ...body });

// Shown on the login page, to tell which version is live. Raise it with each release, here and in package.json.
const VERSION = '0.11.0';

/* ---------- small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
const monday = (s) => plus(s, -((at(s).getDay() + 6) % 7));
const fmt = (s, o = { day: 'numeric', month: 'short' }) => at(s).toLocaleDateString('en-GB', o);
const nice = (s) => (s === today() ? 'Today' : s === plus(today(), -1) ? 'Yesterday' : fmt(s, { weekday: 'short', day: 'numeric', month: 'short' }));
const ago = (s) => (s === today() ? 'today' : s === plus(today(), -1) ? 'yesterday' : fmt(s, { weekday: 'short', day: 'numeric', month: 'short' }));
const n = (v) => Number(v).toLocaleString('en-GB', { maximumFractionDigits: 1 });
const total = (a, k) => a.reduce((s, x) => s + (Number(x[k]) || 0), 0);
const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + n(Math.abs(v));
const plural = (c, w) => `${n(c)} ${w}${c === 1 ? '' : 's'}`;
const uid = () => Math.random().toString(36).slice(2, 10);
const TICK = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';
const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  account: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3-7 8-7s8 2.500 8 7"/>'),
  meals: icon('<path d="M6 3v7a2 2 0 004 0V3M8 12v9M17 3c-2 1-3 4-3 7h3zM17 10v11"/>'),
  workout: icon('<path d="M7 7v10M3.5 9.500v5M17 7v10M20.500 9.500v5M7 12h10"/>'),
  progress: icon('<path d="M4 4v16h16M8 15l4-5 3 3 5-7"/>'),
  people: icon('<circle cx="9" cy="8" r="3.500"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6M16 5a3.500 3.500 0 010 6.500M18 15c2 .8 3 2.500 3 5"/>'),
};

/* ---------- brand colour ---------- */
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const readable = (c, bg, toward, min = 3) => { for (let t = 0; t <= 1; t += 0.1) { const m = mix(c, toward, t); if (contrast(m, bg) >= min) return m; } return toward; };
function paint(b) {
  const c = b?.color ?? '#22252b', s = document.documentElement.style;
  // On a dark screen a black brand turns white and other dark colours lift a little, so buttons still stand out.
  const card = '#191b20', grey = Math.max(...rgb(c)) - Math.min(...rgb(c)) < 24;
  const night = grey && contrast(c, card) < 2 ? '#f1f2f4' : readable(c, card, '#ffffff', 2);
  const on = (x) => (contrast(x, '#ffffff') >= contrast(x, '#111111') ? '#ffffff' : '#111111');
  s.setProperty('--brand', `light-dark(${c}, ${night})`);
  s.setProperty('--on', `light-dark(${on(c)}, ${on(night)})`);
  // The header is a dark shade of the brand colour, always dark enough for white text.
  let deep = c; for (let t = 0.4; t <= 1; t += 0.05) { deep = mix(c, '#0c0d10', t); if (contrast(deep, '#ffffff') >= 9) break; }
  s.setProperty('--deep', deep); s.setProperty('--deeper', mix(deep, '#08090b', 0.5));
  let glow = c; for (let t = 0.12; contrast(glow, '#ffffff') < 4.6 && t <= 1; t += 0.04) glow = mix(c, deep, t);
  s.setProperty('--glow', glow);
  $('meta[name=theme-color]')?.setAttribute('content', deep);
  // Charts and focus rings use the brand colour, shifted only as far as needed to stay visible.
  s.setProperty('--mark', `light-dark(${readable(c, '#f4f4f6', '#111111')}, ${readable(c, '#202327', '#ffffff')})`);
  if (!window.PT_API) document.title = b?.brand ?? 'Coaching app';
}

/* ---------- state ---------- */
const slug = window.PT_API ? null : /^\/p\/([a-z0-9-]+)/.exec(location.pathname)?.[1];
let S = { user: null, brand: null };
let draft = null; // the day of a plan being edited
const edits = new Map(); // days with unsaved changes, by client, plan, week and weekday
const heads = new Map(); // unsaved plan names and notes, by client, plan and week
let view = 0; // guards against a slow screen painting over a newer one

const NAV = {
  owner: [['coaches', 'Coaches', I.people]],
  coach: [['clients', 'Clients', I.people], ['exercises', 'Exercises', I.workout]],
  client: [['workout', 'Workout plan', I.workout], ['meals', 'Meal plan', I.meals], ['weight', 'Weight tracker', I.progress], ['account', 'My account', I.account]],
};

let toastTimer;
function toast(m) { $('#toast').textContent = m; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 3500); }
const badge = (b) => (b?.logo ? `<img src="${esc(b.logo)}" alt="">` : `<b aria-hidden="true">${esc((b?.brand ?? 'G')[0].toUpperCase())}</b>`);

// Screens animate in when you arrive on them, not when they refresh after a save.
let settle, tabAt = null;
function arrive(yes) {
  const el = $('#app'); clearTimeout(settle); el.classList.remove('enter');
  if (yes) { void el.offsetWidth; el.classList.add('enter'); settle = setTimeout(() => el.classList.remove('enter'), 1500); }
}
function slidePill(role, i) {
  const from = tabAt?.role === role ? tabAt.i : i, pill = $('.pill'); tabAt = { role, i };
  if (pill && from !== i && !matchMedia('(prefers-reduced-motion: reduce)').matches) pill.animate([{ transform: `translateX(${from * 100}%)` }, { transform: `translateX(${i * 100}%)` }], { duration: 420, easing: 'cubic-bezier(.22, .8, .26, 1)' });
}

function shell(hero, body, active) {
  document.body.classList.toggle('app', S.user.role === 'client'); // clients get the phone layout at every width
  $('#app').innerHTML = `<header class="top"><div class="in"><div class="bar">
    <div class="name">${badge(S.brand)}<span>${esc(S.brand?.brand ?? 'Gym owner')}</span></div>
    <nav aria-label="Main"><i class="pill" style="--i:${Math.max(0, NAV[S.user.role].findIndex(([h]) => h === active))}"></i>${NAV[S.user.role].map(([h, l, i]) => `<a href="#${h}" ${h === active ? 'aria-current="page"' : ''}>${i}${l}</a>`).join('')}</nav>
    ${S.user.role === 'client' ? '' : '<button class="out" data-do="logout">Log out</button>'}</div>${hero}</div></header><main><div class="in">${body}</div></main>`;
  slidePill(S.user.role, Math.max(0, NAV[S.user.role].findIndex(([h]) => h === active)));
  drawCharts();
}
const title = (h, p = '') => `<div class="hero"><h1>${h}</h1>${p ? `<p>${p}</p>` : ''}</div>`;

/* ---------- login ---------- */
function loginScreen() {
  document.body.classList.remove('app');
  const b = S.brand;
  $('#app').innerHTML = `<div class="login"><div class="side"><div class="name">${badge(b)}<span>${esc(b?.brand ?? 'Coaching app')}</span></div><h1>${esc(b?.tagline || (b ? `Train with ${b.brand}` : 'Your plan, your progress'))}</h1></div>
  <div class="form"><form data-form="login"><h2>Log in</h2>
  <label>Email<input id="email" name="email" type="email" autocomplete="username" required></label>
  <label>Password<input id="password" name="password" type="password" autocomplete="current-password" required></label>
  <p class="err" role="alert"></p><button class="btn">Log in</button><small>Forgotten your password? Ask your coach for a new one.</small><small>Version ${VERSION}</small></form></div></div>`;
}
function firstPassword() {
  document.body.classList.remove('app');
  $('#app').innerHTML = `<div class="login"><div class="side"><div class="name">${badge(S.brand)}<span>${esc(S.brand?.brand ?? 'Coaching app')}</span></div><h1>Welcome, ${esc(S.user.name.split(' ')[0])}</h1></div>
  <div class="form"><form data-form="password"><h2>Choose your own password</h2>
  <label>Temporary password<input id="current" name="current" type="password" autocomplete="current-password" required></label>
  <label>New password <small>at least 8 characters</small><input id="next" name="next" type="password" autocomplete="new-password" minlength="8" required></label>
  <p class="err" role="alert"></p><button class="btn">Save and continue</button><button type="button" class="link" data-do="logout">Log out</button></form></div></div>`;
}

/* ---------- charts: one series each, drawn at the real width ---------- */
const charts = new Map();
const watcher = new ResizeObserver((es) => es.forEach((e) => drawChart(e.target)));
const chart = (id, spec) => { charts.set(id, spec); return `<div class="chart" id="${id}" role="img" aria-label="${esc(spec.label)}"></div>`; };
function drawCharts() { watcher.disconnect(); document.querySelectorAll('.chart').forEach((el) => watcher.observe(el)); }
function drawChart(el) {
  const { type, data, goal, unit } = charts.get(el.id), W = el.clientWidth, H = el.clientHeight, L = 46, R = 14, T = 26, B = 26;
  if (!W) return;
  const vals = data.map((d) => d.v).concat(goal ?? []);
  let lo = 0, hi = Math.max(...vals, 1);
  if (type === 'line') { lo = Math.min(...vals); hi = Math.max(...vals); const p = Math.max((hi - lo) * 0.15, 0.5); lo = Math.floor(lo - p); hi = Math.ceil(hi + p); } else hi *= 1.05;
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo)), slot = (W - L - R) / data.length;
  const x = (i) => (type === 'line' ? (data.length === 1 ? (L + W - R) / 2 : L + ((W - L - R) * i) / (data.length - 1)) : L + slot * (i + 0.5));
  const short = (v) => (v >= 1000 ? n(v / 1000) + 'k' : n(v));
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${short(type === 'line' ? v : Math.round(v))}</text>`).join('');
  const every = Math.ceil(data.length / Math.max(2, Math.floor((W - L) / 68)));
  const labels = data.map((d, i) => ((data.length - 1 - i) % every ? '' : `<text x="${x(i)}" y="${H - 4}" text-anchor="${type === 'line' && i === data.length - 1 && i ? 'end' : 'middle'}">${esc(d.l)}</text>`)).join('');
  const bw = Math.min(26, slot - 2);
  const marks = type === 'line'
    ? `<polyline class="line-mark" pathLength="1" fill="none" stroke="var(--mark)" stroke-width="2" stroke-linejoin="round" points="${data.map((d, i) => `${x(i)},${y(d.v)}`).join(' ')}"/>${data.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.v)}" r="4.5" fill="var(--mark)" stroke="var(--card)" stroke-width="2"/>`).join('')}`
    : data.map((d, i) => { const h = y(0) - y(d.v), r = Math.min(4, h, bw / 2); return h > 0 ? `<path class="bar-mark" fill="var(--mark)" d="M${x(i) - bw / 2} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>` : ''; }).join('');
  const aim = goal ? `<line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--ink)" stroke-dasharray="5 4"/><text x="${W - R}" y="${y(goal) - 7}" text-anchor="end" style="fill:var(--ink);paint-order:stroke;stroke:var(--card);stroke-width:4px">Goal ${n(goal)}</text>` : '';
  el.innerHTML = `<svg aria-hidden="true">${grid}${marks}${aim}${labels}</svg><div class="tip" hidden></div>`;
  const tip = $('.tip', el);
  el.onpointermove = el.onpointerdown = (e) => {
    const px = e.clientX - el.getBoundingClientRect().left;
    let i = 0; data.forEach((_, k) => { if (Math.abs(x(k) - px) < Math.abs(x(i) - px)) i = k; });
    tip.hidden = false; tip.textContent = `${data[i].full ?? data[i].l}: ${n(data[i].v)} ${unit}`;
    tip.style.left = Math.min(W - tip.offsetWidth / 2, Math.max(tip.offsetWidth / 2, x(i))) + 'px';
  };
  el.onpointerleave = () => { tip.hidden = true; };
}
const days = (k) => Array.from({ length: k }, (_, i) => plus(today(), i - k + 1));
function progressCharts(r) {
  const byDay = Object.fromEntries(r.steps.map((s) => [s.date, s.steps]));
  const weeks = Array.from({ length: 8 }, (_, i) => plus(monday(today()), (i - 7) * 7));
  const none = (t) => `<p class="empty dim">${t}</p>`;
  return {
    weight: r.weights.length ? chart('c-weight', { type: 'line', unit: 'kg', goal: r.goals.kg, label: `Weekly weight, latest ${r.weights.at(-1).kg} kg`, data: r.weights.slice(-16).map((w) => ({ l: fmt(w.date), v: w.kg })) }) : none('No weigh-ins yet.'),
    steps: r.steps.length ? chart('c-steps', { type: 'bar', unit: 'steps', goal: r.goals.steps, label: 'Steps per day, last 14 days', data: days(14).map((d) => ({ l: fmt(d), v: byDay[d] ?? 0 })) }) : none('No steps logged yet.'),
    cardio: r.cardio.length ? chart('c-cardio', { type: 'bar', unit: 'minutes', goal: r.goals.cardio, label: 'Cardio minutes per week, last 8 weeks', data: weeks.map((w) => ({ l: fmt(w), full: 'Week of ' + fmt(w), v: total(r.cardio.filter((c) => c.date >= w && c.date <= plus(w, 6)), 'minutes') })) }) : none('No cardio logged yet.'),
  };
}

/* ---------- exercise targets ---------- */
// Plain kg is the normal way. The others are extras a coach can pick for any exercise.
const UNITS = { '': ['Weight in kg', 'Weight (kg)'], side: ['Weight on each side', 'Kg a side'], each: ['Pair of dumbbells', 'Kg each'], pin: ['Machine pin number', 'Pin'], body: ['Bodyweight'], timed: ['Timed hold'], cardio: ['Cardio'], mobility: ['Stretching or recovery'] };
const VARIATIONS = ['Narrow grip', 'Wide grip', 'Underhand grip', 'Neutral grip', 'Single arm', 'Incline', 'Seated', 'Standing', 'Barbell', 'Dumbbells', 'Cables', 'Machine'];
const isActivity = (x) => x.unit === 'cardio' || x.unit === 'mobility';
const loadLabel = (x) => UNITS[x.unit ?? '']?.[1];
const setCount = (x) => x.sets.length;
const called = (x) => `${esc(x.name)}${x.variation ? ` <small>${esc(x.variation)}</small>` : ''}`;
const loadText = (kg, unit) => (unit === 'pin' ? `pin ${n(kg)}` : `${n(kg)} kg${unit === 'side' ? ' a side' : unit === 'each' ? ' dumbbells' : ''}`);
const activityText = (v, x) => [v.far != null && `${n(v.far)} ${x.dist === 'm' ? 'm' : 'km'}`, v.mins != null && `${n(v.mins)} min`].filter(Boolean).join(', ');
// The target in words, such as "8 reps at 40 kg". Sets that differ read "10, 8, 6 reps at 60, 65, 70 kg".
const aim = (x) => {
  if (isActivity(x)) return activityText(x, x);
  const each = (k) => { const v = x.sets.map((s) => s[k]); return v.every((a) => a === v[0]) ? v.slice(0, 1) : v; }, reps = each('reps'), kg = each('kg');
  const word = reps.every((r) => /^[\d\s-]+$/.test(r)) ? (x.unit === 'timed' ? ' sec' : ' reps') : '', how = x.unit === 'each' ? 'with' : x.unit === 'pin' ? 'on' : 'at';
  const load = loadLabel(x) && kg.some((v) => v != null) ? ` ${how} ${kg.length === 1 ? loadText(kg[0], x.unit) : `${x.unit === 'pin' ? 'pins ' : ''}${kg.map((v) => (v == null ? '–' : n(v))).join(', ')}${loadText(0, x.unit).replace(/^(pin )?0/, '')}`}` : '';
  return `${esc(reps.join(', '))}${word}${load}${x.unit === 'body' ? ', bodyweight' : ''}`;
};
const setText = (s, e) => (isActivity(e) ? activityText(s, e) || 'done' : [s.kg != null ? `${loadText(s.kg, e.unit)}${s.reps != null ? ` × ${s.reps}` : ''}` : s.reps != null ? `${s.reps} ${e.unit === 'timed' ? 'sec' : 'reps'}` : '', s.rest != null ? `rest ${s.rest}s` : ''].filter(Boolean).join(', ') || 'skipped');
const setsText = (e) => e.sets.map((s) => setText(s, e)).join(' / ') || (isActivity(e) ? 'done' : 'done, no numbers logged');
// Finds this exercise in a logged workout. A narrow grip is not compared with a wide one.
const libOf = (id) => /^ex\d+/.exec(id)?.[0];
const sameLift = (w, x) => { const all = w.entries.filter((e) => libOf(e.id) === (x.lib ? `ex${x.lib}` : libOf(x.id)) && (!e.variation || e.variation.toLowerCase() === (x.variation ?? '').trim().toLowerCase())); return all.find((e) => e.id === x.id) ?? all[0]; };
const workoutLog = (w, del) => `<li><div class="between"><h3>${esc(w.day_name)}</h3><span class="row"><small>${nice(w.date)}${w.done === 0 ? ', not finished' : ''}</small>${del ? delBtn('workouts', w.id, `${w.day_name}, ${nice(w.date)}`) : ''}</span></div>${w.entries.map((e) => `<div class="dim">${called(e)}: ${setsText(e)}</div>`).join('')}${w.notes ? `<p class="notes">${esc(w.notes)}</p>` : ''}</li>`;
const delBtn = (kind, id, label) => `<button class="x" data-do="delLog" data-kind="${kind}" data-id="${id}" aria-label="Delete ${esc(label)}">×</button>`;

/* ---------- client ---------- */
const macros = (items) => `${n(total(items, 'kcal'))} kcal, ${n(total(items, 'protein'))} g protein, ${n(total(items, 'carbs'))} g carbs, ${n(total(items, 'fat'))} g fat`;
const mealsOn = (p, wd) => (p?.meals ?? []).filter((m) => m.day === wd);
const ate = (r, m, date) => r.meals.some((l) => l.date === date && l.meal_id === m.id && l.plan_id === planAt(r.mealPlans, date)?.id);
// The meal plan running on a date: the latest one that has started by then.
const weekPlan = (plans, date) => plans.find((p) => p.week === monday(date)); // workouts are planned one week at a time
const planAt = (plans, date) => plans.filter((p) => p.week <= monday(date)).at(-1);
// The Monday to Sunday strip. mark(date) says what goes under each date: { text or done, on, label }.
const weekStrip = (tab, date, mark) => {
  const start = monday(date), t = today();
  return `<div class="cal"><div class="between"><a class="arrow" href="#${tab}-${plus(start, -7)}" aria-label="Previous week">${NEXT}</a><h1>${start === monday(t) ? 'This week' : `${fmt(start)} to ${fmt(plus(start, 6))}`}</h1><a class="arrow" href="#${tab}-${plus(start, 7)}" aria-label="Next week">${NEXT}</a></div>
    <ol>${WD.map((l, i) => { const d = plus(start, i), k = mark(d); return `<li><a href="#${tab}-${d}" class="${k.on ? 'train' : ''}" ${d === date ? 'aria-current="date"' : ''} aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${k.label}"><span>${l}</span><b>${at(d).getDate()}</b><span>${k.done ? TICK : k.text}</span></a></li>`; }).join('')}</ol></div>`;
};
const CARDIO = ['Walk', 'Run', 'Cycle', 'Row', 'Swim', 'Cross trainer', 'Stairs', 'Class', 'Other'];

const NEXT = '<svg viewBox="0 0 24 24" width="24" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const logList = (kind, rows, max, line, val) => (rows.length ? `<ul class="lines">${rows.slice(-max).reverse().map((x) => `<li class="between"><span>${line(x)}</span><span class="row"><strong class="num">${val(x)}</strong>${x.planned ? '' : delBtn(kind, x.id, val(x) + ', ' + nice(x.date))}</span></li>`).join('')}</ul>` : '');

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const weekday = (s) => (at(s).getDay() + 6) % 7;
const planned = (p, date) => p.days.findIndex((d) => d.weekdays?.includes(weekday(date)));
let W = null; // the workout on screen: { r, date, day }

const draftKey = (x) => `pt-sets-${S.user.id}-${W.date}-${W.day.id}-${x}`;
const drafts = {
  get(x) { try { return JSON.parse(localStorage.getItem(draftKey(x))); } catch { return null; } },
  set(x, v) { try { if (v) localStorage.setItem(draftKey(x), JSON.stringify(v)); else localStorage.removeItem(draftKey(x)); } catch { /* storage is a convenience only */ } },
};
const readSets = () => [...document.querySelectorAll('#dlg [data-set]')].map((r) => Object.fromEntries([...r.querySelectorAll('input')].map((i) => [i.dataset.k, i.value])));

// The day's macros: what the ticked meals add up to, against everything planned for the day.
let M = null; // the meals on screen: { date, list, eaten(meal), later }
const MACROS = [['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']];
function daySoFar(p) {
  const all = M.list.flatMap((m) => m.items), had = M.list.filter(M.eaten).flatMap((m) => m.items), sum = (a, k) => Math.round(total(a, k)), part = (k) => { const goal = total(all, k); return goal ? Math.min(100, (total(had, k) / goal) * 100) : 0; };
  const kcal = sum(all, 'kcal'), eaten = sum(had, 'kcal'), count = M.list.filter(M.eaten).length, day = `${nice(M.date)}${p.name ? `, ${esc(p.name)}` : ''}`;
  if (!kcal && !MACROS.some(([k]) => sum(all, k))) return `<section class="macros"><p class="dim">${day}</p><h2>${count} of ${plural(M.list.length, 'meal')} eaten</h2></section>`;
  const left = kcal - eaten;
  return `<section class="macros"><p class="dim">${day}</p><div class="dial"><div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle class="fill" cx="60" cy="60" r="52" pathLength="100" data-part="kcal" data-v="${part('kcal')}" style="--v:${part('kcal')}"/></svg><p><strong>${n(M.later ? kcal : eaten)}</strong><small>${M.later ? 'kcal' : `of ${n(kcal)} kcal`}</small></p></div>
      <div>${M.later ? `<h2>${plural(M.list.length, 'meal')} planned</h2>` : `<h2>${left > 0 ? `${n(left)} kcal to go` : 'Target reached'}</h2><p class="dim">${count} of ${plural(M.list.length, 'meal')} eaten</p>`}</div></div>
    <ul class="bars">${MACROS.map(([k, l]) => { const goal = sum(all, k), got = sum(had, k); return `<li><strong>${l}</strong>${M.later ? `<span class="num">${n(goal)} g</span>` : `<span class="num">${n(got)} <small>of ${n(goal)} g</small></span><div class="meter"><i data-part="${k}" data-v="${part(k)}" style="width:${part(k)}%"></i></div><small>${goal > got ? `${n(goal - got)} g to go` : 'Done'}</small>`}</li>`; }).join('')}</ul></section>`;
}

// The workout under way: every exercise to tap and log, then a button to complete it.
function workoutScreen(day, idx, date, log, item) {
  const left = day.exercises.filter((x) => !log?.entries.some((e) => e.id === x.id)).length, size = day.exercises.length, done = log && log.done !== 0, later = date > today();
  return ['workout', `<div class="hero"><a class="back" href="#workout-${date}-${idx}">Back to the week</a><h1>${esc(day.name)}</h1><p>${later ? nice(date) : done ? 'Workout complete' : `${size - left} of ${size} done`}</p>${later ? '' : `<div class="meter"><i style="width:${done ? 100 : ((size - left) / size) * 100}%"></i></div>`}</div>`,
    `<div class="stackd"><section><ul class="lines">${day.exercises.map(item).join('')}</ul></section>
    ${later ? `<p class="dim">You can log this workout on ${fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })}.</p>` : done ? `<a class="btn" href="#workout-${date}-${idx}">Done</a><button class="link" data-do="reopen">Mark as not finished</button>` : `<button class="btn" data-do="finish" data-left="${left}">Complete workout</button>`}</div>`];
}

const screens = {
  async workout(arg) {
    const m = /^(\d{4}-\d\d-\d\d)(?:-(\d+)(-go)?)?$/.exec(arg ?? ''), t = today(), date = m?.[1] ?? t;
    const { record: r } = await api('client.home'), p = weekPlan(r.workoutPlans, date);
    const logs = r.workouts.filter((w) => w.date === date), mine = logs.filter((w) => w.plan_id === p?.id);
    const byDay = Object.fromEntries(r.steps.map((s) => [s.date, s.steps])), week = days(7), goal = r.goals.steps, now = byDay[t] ?? 0, top = Math.max(goal ?? 0, ...week.map((d) => byDay[d] ?? 0), 1);
    const mins = total(r.cardio.filter((c) => c.date >= monday(t)), 'minutes');
    // What to show: the workout they chose, else one already logged that day, else the scheduled one.
    const logged = p ? p.days.findIndex((d) => mine.some((w) => w.day_id === d.id)) : -1;
    const idx = !p ? -1 : m?.[2] != null ? Number(m[2]) : logged >= 0 ? logged : planned(p, date), day = p?.days[idx];
    W = day ? { r, date, day, idx } : null;
    const log = day && mine.find((w) => w.day_id === day.id), others = p ? p.days.map((d, i) => [d, i]).filter(([, i]) => i !== idx) : [];
    const swap = date <= t && others.length ? `<div class="row">${others.map(([d, i]) => `<a class="btn small plain" href="#workout-${date}-${i}">${esc(d.name)}${d.weekdays.length ? `, ${WD[d.weekdays[0]]}` : ''}</a>`).join('')}</div>` : '';
    const cal = weekStrip('workout', date, (d) => { const those = r.workouts.filter((w) => w.date === d), done = those.some((w) => w.done !== 0), on = those.length > 0 || (!!p && planned(p, d) >= 0); return { done, on, text: on ? 'Train' : p ? 'Rest' : '–', label: done ? 'workout complete' : on ? 'training day' : p ? 'rest day' : 'not planned yet' }; });
    const item = (x) => { const e = log?.entries.find((y) => y.id === x.id), open = drafts.get(x.id); return `<li><button class="go" data-do="exercise" data-id="${esc(x.id)}"><span class="box ${e ? 'on' : ''}">${TICK}</span><span class="grow"><h3>${called(x)}</h3><span class="dim">${open ? 'Not saved yet' : e ? setsText(e) : `${aim(x) || esc(x.note)}${x.rest ? `, rest ${esc(x.rest)}` : ''}`}</span></span>${isActivity(x) ? '' : `<strong class="num">${plural(setCount(x), 'set')}</strong>`}${NEXT}</button></li>`; };
    if (day && m?.[3]) return workoutScreen(day, idx, date, log, item);
    const count = day ? day.exercises.filter((x) => log?.entries.some((e) => e.id === x.id)).length : 0, size = day?.exercises.length, sets = day ? day.exercises.reduce((k, x) => k + setCount(x), 0) : 0, done = log && log.done !== 0;
    const main = !p?.days.length ? '<p class="empty">Your coach has not planned this week yet.</p>'
      : day ? `<section class="session"><p class="dim">${nice(date)}${p.name ? `, ${esc(p.name)}` : ''}</p><h2>${esc(day.name)}</h2>
          ${done ? `<p class="finished"><span class="box on">${TICK}</span><strong>Workout complete</strong></p>` : `<p>${log ? `${count} of ${plural(size, 'exercise')} done` : [plural(size, 'exercise'), sets && plural(sets, 'set')].filter(Boolean).join(', ')}</p>${log ? `<div class="meter"><i style="width:${(count / size) * 100}%"></i></div>` : ''}`}
          <a class="btn ${done || date > t ? 'plain' : ''}" href="#workout-${date}-${idx}-go">${done ? 'View or change workout' : date > t ? 'See the exercises' : log ? 'Continue workout' : 'Start workout'}</a>
          ${date > t && weekPlan(r.workoutPlans, t)?.id === p.id ? `<a class="btn plain" href="#workout-${t}-${idx}">Do this workout today instead</a>` : ''}
          ${done ? `<form data-form="note" class="panel"><label>How did it feel? <small>your coach sees this</small><textarea id="notes" name="notes" maxlength="1000">${esc(log.notes)}</textarea></label><button class="btn plain">Save note</button></form>` : ''}
          ${p.notes ? `<p class="notes dim">${esc(p.notes)}</p>` : ''}${swap ? `<details class="fold"><summary>Do a different workout</summary>${swap}</details>` : ''}</section>`
      : `<section class="empty"><h2>Rest day</h2><p>${nice(date)}. Nothing planned, so let your body recover.</p>${swap ? `<p class="dim">Want to train anyway?</p>${swap}` : ''}</section>`;
    const older = logs.filter((w) => w !== log);
    return ['workout', cal, `<div class="stackd">${main}${older.length ? `<section><h2>Also logged</h2><ul class="lines">${older.map((w) => workoutLog(w)).join('')}</ul></section>` : ''}
      <section class="steps"><div><h2>Steps today</h2><p class="big">${n(now)}</p><p>${goal ? (now >= goal ? `Goal of ${n(goal)} reached` : `${n(goal - now)} to go`) : 'Add your total from your phone or watch'}</p></div>
        <ol class="week" aria-label="Steps in the last 7 days">${week.map((d) => { const v = byDay[d] ?? 0; return `<li class="${d === t ? 'now' : ''}"><span>${v ? n(Math.round(v / 100) / 10) + 'k' : '–'}</span><i style="height:${(v / top) * 100}%"></i><span>${fmt(d, { weekday: 'short' })}</span></li>`; }).join('')}</ol>
        <form data-form="steps"><label>Today's total<input id="steps" name="steps" type="number" inputmode="numeric" min="0" max="150000" required value="${byDay[t] ?? ''}"></label><button class="btn">Save steps</button></form></section>
      <section><div class="between"><h2>Cardio this week</h2><span class="num">${n(mins)}${r.goals.cardio ? ` of ${n(r.goals.cardio)}` : ''} min</span></div>${r.goals.cardio ? `<div class="meter"><i style="width:${Math.min(100, (mins / r.goals.cardio) * 100)}%"></i></div>` : ''}
        <form class="panel" data-form="cardio" style="margin-top:14px"><label>Activity<select id="type" name="type">${CARDIO.map((c) => `<option>${c}</option>`).join('')}</select></label><div class="two"><label>Minutes<input id="minutes" name="minutes" type="number" inputmode="numeric" min="1" max="1440" required></label><label>Distance (km)<input id="km" name="km" type="number" inputmode="decimal" step="0.01" min="0" max="1000" placeholder="Optional"></label></div><button class="btn">Add cardio</button></form></section></div>`];
  },
  async meals(arg) {
    const t = today(), date = /^\d{4}-\d\d-\d\d$/.test(arg ?? '') ? arg : t, { record: r } = await api('client.home'), p = planAt(r.mealPlans, date), list = mealsOn(p, weekday(date));
    const strip = weekStrip('meals', date, (d) => { const m = mealsOn(p, weekday(d)), k = m.filter((x) => ate(r, x, d)).length; return { on: !!m.length, done: !!m.length && k === m.length, text: m.length ? `${k}/${m.length}` : '–', label: m.length ? `${k} of ${plural(m.length, 'meal')} eaten` : 'no meals planned' }; });
    M = { date, list, eaten: (m) => ate(r, m, date), later: date > t };
    const block = (m) => { const done = M.eaten(m), kcal = total(m.items, 'kcal'); return `<section class="meal ${done ? 'eaten' : ''}">${M.later ? '' : `<button class="check" data-do="meal" data-id="${esc(m.id)}" aria-pressed="${done}" aria-label="${esc(m.name)} eaten"><span class="box">${TICK}</span></button>`}
      <button class="go" data-do="openMeal" data-id="${esc(m.id)}"><span class="grow">${m.time ? `<span class="dim">${esc(m.time)}</span>` : ''}<h3>${esc(m.name)}</h3></span>${kcal ? `<span class="num dim">${n(Math.round(kcal))} kcal</span>` : ''}${NEXT}</button></section>`; };
    return ['meals', strip, !p?.meals.length ? '<p class="empty">Your coach has not added a meal plan yet.</p>' : !list.length ? `<section class="empty"><h2>No meals planned</h2><p>${nice(date)}. Your coach has not set any meals for this day.</p></section>`
      : `<div class="stackd">${daySoFar(p)}<div class="meals">${list.map(block).join('')}</div>${p.notes ? `<section><h2>From your coach</h2><p class="notes">${esc(p.notes)}</p></section>` : ''}</div>`];
  },
  async weight() {
    const { record: r } = await api('client.home'), w = r.weights, last = w.at(-1), weighed = last?.week === monday(today()), diff = w.length > 1 ? last.kg - w[0].kg : 0, goal = r.goals.kg;
    return ['weight', last ? `<div class="hero"><p>${weighed ? 'This week' : `Last weigh-in, ${fmt(last.date)}`}</p><h1 class="big">${n(last.kg)} kg</h1><p>${[w.length > 1 && (Math.abs(diff) < 0.05 ? `No change since ${fmt(w[0].date)}` : `${n(Math.abs(diff))} kg ${diff < 0 ? 'down' : 'up'} since ${fmt(w[0].date)}`), goal && `target ${n(goal)} kg`].filter(Boolean).join(', ')}</p></div>` : title('Weight tracker', 'Your first weigh-in sets your starting point.'), `<div class="stackd">
      <form class="panel" data-form="weight"><h2>${weighed ? "Change this week's weight" : "Log this week's weight"}</h2><div class="two"><label>Weight (kg)<input id="kg" name="kg" type="number" inputmode="decimal" step="0.1" min="25" max="400" required></label><button class="btn">Save weight</button></div></form>
      ${last ? `<section><h2>Weekly weight (kg)</h2>${progressCharts(r).weight}</section><section><h2>Weigh-ins</h2>${logList('weights', w, 12, (x) => nice(x.date), (x) => n(x.kg) + ' kg')}</section>` : ''}</div>`];
  },
  async account() {
    const { record: r } = await api('client.home'), g = r.goals, u = S.user, c = progressCharts(r);
    const goals = [['Steps', g.steps && `${n(g.steps)} a day`], ['Cardio', g.cardio && `${n(g.cardio)} min a week`], ['Target weight', g.kg && `${n(g.kg)} kg`]].filter((x) => x[1]);
    return ['account', title(esc(u.name), esc(u.email)), `<div class="stackd">
      ${goals.length ? `<section><h2>My goals</h2><ul class="lines">${goals.map(([l, v]) => `<li class="between"><span>${l}</span><strong class="num">${v}</strong></li>`).join('')}</ul></section>` : ''}
      <section><h2>My activity</h2>
        <details class="fold"><summary>Steps</summary>${c.steps}${logList('steps', r.steps, 7, (x) => nice(x.date), (x) => n(x.steps))}</details>
        <details class="fold"><summary>Cardio</summary>${c.cardio}${logList('cardio', r.cardio, 7, (x) => `${esc(x.type)}<br><span class="dim">${nice(x.date)}${x.km ? `, ${n(x.km)} km` : ''}${x.planned ? ', from your workout' : ''}</span>`, (x) => x.minutes + ' min')}</details>
        <details class="fold"><summary>Workouts</summary>${r.workouts.length ? `<ul class="lines">${r.workouts.slice(-8).reverse().map((x) => workoutLog(x, true)).join('')}</ul>` : '<p class="empty dim">Workouts you log show up here.</p>'}</details></section>
      <section><h2>Login</h2><details class="fold"><summary>Change password</summary><form data-form="password"><label>Current password<input id="current" name="current" type="password" autocomplete="current-password" required></label><label>New password <small>at least 8 characters</small><input id="next" name="next" type="password" autocomplete="new-password" minlength="8" required></label><p class="err" role="alert"></p><button class="btn">Save password</button></form></details></section>
      <button class="btn plain" data-do="logout">Log out</button></div>`];
  },

  /* ---------- coach ---------- */
  async clients() {
    const { clients } = await api('coach.clients'), on = clients.filter((c) => c.active), off = clients.filter((c) => !c.active), due = on.filter((c) => !c.weighedIn);
    const row = (c) => `<tr><td><a href="#client-${c.id}">${esc(c.name)}</a><br><span class="dim">${!c.signedIn ? 'Has not logged in yet' : `${c.trainingDays ? `${c.workoutName ? esc(c.workoutName) + ', ' : ''}${plural(c.trainingDays, 'training day')} this week` : 'No workouts planned this week'}, ${c.mealDays ? (c.mealDays === 7 ? 'meals every day' : `meals on ${plural(c.mealDays, 'day')}`) : 'no meal plan'}`}</span></td>
      <td data-l="Steps a day">${c.avgSteps == null ? '–' : n(c.avgSteps)}</td><td data-l="Cardio">${n(c.cardio)} min</td><td data-l="Workouts">${c.workouts}</td><td data-l="Weight">${c.kg == null ? '–' : n(c.kg) + ' kg'}</td><td data-l="Change">${c.change == null ? '–' : signed(c.change) + ' kg'}</td><td data-l="Weigh-in">${c.weighedIn ? 'Done' : '<strong>Due</strong>'}</td></tr>`;
    return ['clients', title(!on.length ? 'Add your first client' : due.length ? `${plural(due.length, 'client')} still to weigh in this week` : 'Everyone has weighed in this week'), `<div class="stackd"><section><div class="between"><h2>${plural(on.length, 'client')}</h2><button class="btn" data-do="addClient">Add client</button></div>
      ${on.length ? `<table class="people"><thead><tr><th>Client</th><th>Steps a day</th><th>Cardio</th><th>Workouts</th><th>Weight</th><th>Change</th><th>Weigh-in</th></tr></thead><tbody>${on.map(row).join('')}</tbody></table><p class="dim" style="margin-top:12px">Steps are the average of days logged in the last 7. Cardio and workouts are for this week. Change is since the first weigh-in.</p>` : '<p class="empty">Enter a name and email address, and the app makes a login you can send them.</p>'}</section>
      ${off.length ? `<section><h2>Paused</h2><ul class="lines">${off.map((c) => `<li><a href="#client-${c.id}">${esc(c.name)}</a></li>`).join('')}</ul></section>` : ''}<p><a href="#branding">Your branding and client login link</a></p></div>`];
  },
  async client(arg) {
    const [, id, tab, wk, wd] = /^(\d+)(?:-(workouts|meals)(?:-(\d{4}-\d\d-\d\d))?(?:-([0-6]))?)?$/.exec(arg) ?? [], { client: c, record: r, copyFrom, exercises, saved: reuse, longAgo } = await api('coach.client', { id });
    const tabs = [['', 'Overview'], ['-workouts', 'Workout plan'], ['-meals', 'Meal plan']].map(([h, l]) => `<a href="#client-${c.id}${h}" ${h === (tab ? '-' + tab : '') ? 'aria-current="page"' : ''}>${l}</a>`).join('');
    const hero = `<div class="hero"><a class="back" href="#clients">All clients</a><h1>${esc(c.name)}</h1><p>${esc(c.email)}${!c.active ? ', paused' : c.signedIn ? '' : ', has not logged in yet'}</p></div><div class="tabs">${tabs}</div>`;
    return ['clients', hero, tab ? dayEditor(c, r, tab === 'meals' ? 'meal' : 'workout', monday(wk ?? today()), wd == null ? (wk && monday(wk) !== monday(today()) ? 0 : weekday(today())) : Number(wd), copyFrom, exercises, reuse, longAgo) : clientOverview(c, r)];
  },
  async exercises() {
    const list = (await api('coach.exercises')).exercises.filter((e) => e.active);
    return ['exercises', title('Exercises', "Build your list here, then pick from it when you write a client's workout plan."), `<div class="stackd"><form class="panel" data-form="exerciseAdd"><div class="addline"><label>New exercise<input id="exname" name="name" maxlength="80" required placeholder="Bench press" autocomplete="off"></label><button class="btn">Add</button></div><p class="err" role="alert"></p></form>
      <section><h2>${plural(list.length, 'exercise')}</h2>${list.length ? `<ul class="lines">${list.map((e) => `<li class="between"><span><h3>${esc(e.name)}</h3>${e.video ? '<span class="dim">Has a video</span>' : ''}</span><span class="row"><button class="btn small plain" data-do="editExercise" data-id="${e.id}" data-name="${esc(e.name)}" data-video="${esc(e.video)}">Edit</button><button class="x" data-do="removeExercise" data-id="${e.id}" data-name="${esc(e.name)}" aria-label="Remove ${esc(e.name)}">×</button></span></li>`).join('')}</ul>` : '<p class="empty">Add your first exercise above. You can add a video link to any of them later.</p>'}</section></div>`];
  },
  async branding() {
    const b = S.brand, link = window.PT_API ? `your-domain/p/${b.slug}` : `${location.origin}/p/${b.slug}`;
    return ['clients', title('Make it yours', 'Your clients see this name, logo and colour everywhere in the app.'), `<div class="cols"><form class="panel" data-form="brand"><label>Business name<input id="brand" name="brand" maxlength="60" required value="${esc(b.brand)}"></label><label>Tagline <small>shown on the login screen</small><input id="tagline" name="tagline" maxlength="80" value="${esc(b.tagline)}"></label>
      <label>Brand colour<input id="color" name="color" type="color" value="${esc(b.color)}"></label><label>Logo <small>a square image works best</small><input id="logo" name="logo" type="file" accept="image/*"></label>${b.logo ? '<label class="row"><input id="nologo" name="nologo" type="checkbox" style="width:22px;min-height:22px;margin:0"> Remove the current logo</label>' : ''}
      <p class="err" role="alert"></p><div class="row"><button class="btn">Save branding</button></div></form>
      <section class="panel"><h2>Your clients' login page</h2><p class="cred" >${esc(link)}</p><p style="margin-top:12px">Clients open this on their phone and choose “Add to Home Screen” to keep it like an app.</p></section></div>`];
  },

  /* ---------- gym owner ---------- */
  async coaches() {
    const { coaches } = await api('owner.coaches');
    return ['coaches', title('Your coaches', 'Each coach has their own branded app and sees only their own clients.'), `<section><div class="between"><h2>${plural(coaches.length, 'coach').replace('coachs', 'coaches')}</h2><button class="btn" data-do="addCoach">Add coach</button></div>${coaches.length ? `<ul class="lines">${coaches.map((c) => `<li class="between" style="flex-wrap:wrap"><div class="row" style="flex:1 1 260px"><span style="width:44px;height:44px;border-radius:8px;background:${esc(c.color)}"></span><div><h3>${esc(c.brand)}</h3><div class="dim">${esc(c.name)}, ${esc(c.email)}</div><div class="dim">${c.active ? plural(c.clients, 'active client') + (c.signedIn ? '' : ', has not logged in yet') : 'Paused'}</div></div></div><div class="row"><button class="btn small plain" data-do="reset" data-op="owner.resetCoach" data-id="${c.id}" data-name="${esc(c.name)}">New password</button><button class="btn small plain" data-do="pauseCoach" data-id="${c.id}" data-on="${c.active ? '' : 1}" data-name="${esc(c.brand)}">${c.active ? 'Pause' : 'Resume'}</button></div></li>`).join('')}</ul>` : '<p class="empty">Add a coach to give them their own branded app.</p>'}</section>`];
  },
};

function clientOverview(c, r) {
  const ch = progressCharts(r), t = today(), g = c.goals, meals = mealsOn(planAt(r.mealPlans, t), weekday(t)), byWeek = Object.fromEntries(r.weights.map((w) => [w.week, w]));
  // Every week since they started, newest first, so missed check-ins stand out.
  const weeks = []; if (r.weights.length) for (let w = monday(t); w >= r.weights[0].week && weeks.length < 26; w = plus(w, -7)) weeks.push(w);
  const checkIn = (wk) => { const w = byWeek[wk], prev = r.weights.filter((x) => x.week < wk).at(-1), d = w && prev ? Math.round((w.kg - prev.kg) * 10) / 10 : null; return `<li class="between"><span>${w ? nice(w.date) : `Week of ${fmt(wk)}`}</span>${w ? `<span><strong class="num">${n(w.kg)} kg</strong> <span class="num dim">${d == null ? '' : d ? signed(d) : 'same'}</span></span>` : `<span class="${wk === monday(t) ? '' : 'dim'}">${wk === monday(t) ? '<strong>Due</strong>' : 'Missed'}</span>`}</li>`; };
  return `<div class="stackd"><div class="cols">
    <form class="panel" data-form="targets" data-id="${c.id}"><h2>Targets</h2>${goalFields(g)}<p class="err" role="alert"></p><button class="btn">Save targets</button></form>
    <section><h2>This week</h2><div class="facts"><div><strong>${c.avgSteps == null ? '–' : n(c.avgSteps)}</strong><small>steps a day${g.steps ? `, target ${n(g.steps)}` : ''}</small></div><div><strong>${n(c.cardio)}</strong><small>cardio min${g.cardio ? `, target ${n(g.cardio)}` : ''}</small></div><div><strong>${c.workouts}${c.trainingDays ? ` of ${c.trainingDays}` : ''}</strong><small>workouts</small></div>${meals.length ? `<div><strong>${meals.filter((m) => ate(r, m, t)).length} of ${meals.length}</strong><small>meals ticked today</small></div>` : ''}</div>${c.notes ? `<p class="notes" style="margin-top:18px"><strong>Private notes:</strong> ${esc(c.notes)}</p>` : ''}</section>
    <section><h2>Weight (kg)</h2>${ch.weight}</section><section><h2>Weekly check-ins</h2>${weeks.length ? `<ul class="lines">${weeks.slice(0, 6).map(checkIn).join('')}</ul>${weeks.length > 6 ? `<details class="fold"><summary>Earlier weeks</summary><ul class="lines">${weeks.slice(6).map(checkIn).join('')}</ul></details>` : ''}` : '<p class="empty dim">The first weigh-in will show here.</p>'}</section>
    <section><h2>Steps, last 14 days</h2>${ch.steps}</section><section><h2>Cardio, minutes a week</h2>${ch.cardio}</section></div>
    <section><h2>Recent workouts</h2>${r.workouts.length ? `<ul class="lines">${r.workouts.slice(-5).reverse().map((w) => workoutLog(w)).join('')}</ul>` : '<p class="empty dim">No workouts logged yet.</p>'}</section>
    <div class="row"><button class="btn small plain" data-do="editClient" data-id="${c.id}">Edit details and notes</button><button class="btn small plain" data-do="reset" data-op="coach.resetClient" data-id="${c.id}" data-name="${esc(c.name)}">New password</button><button class="btn small plain" data-do="pauseClient" data-id="${c.id}" data-on="${c.active ? '' : 1}">${c.active ? 'Pause this client' : 'Let this client back in'}</button><button class="link bad" data-do="deleteClient" data-id="${c.id}" data-name="${esc(c.name)}">Delete client and their data</button></div></div>`;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const newFood = () => ({ food: '', amount: '', kcal: '', protein: '', carbs: '', fat: '' });
const newMeal = () => ({ id: uid(), name: '', time: '', items: [newFood()] });
const newSet = (reps = '10') => ({ reps, kg: '' });
const newExercise = (lib, unit = '') => ({ lib, sets: unit === 'cardio' ? [] : [newSet(), newSet(), newSet()], rest: '', note: '', ...(unit && { unit, far: '', dist: 'km', mins: '' }) });
const PART = { meal: 'meals', workout: 'workouts' };

// The last time the client logged an exercise before a date.
function lastTime(logs, x, date) {
  const w = logs.filter((l) => l.date < date && sameLift(l, x)?.sets.length).at(-1);
  return w && { date: w.date, entry: sameLift(w, x) };
}
// One exercise in the planner: a row for every set, with what the client did last time beside it. The rest waits under "More options".
function exerciseCard(x, g, { f, rm, name, first, past, last }) {
  const p = `exercises.${g}`, unit = x.unit ?? '', any = 'type="number" inputmode="decimal" min="0" step="any"', load = loadLabel(x), what = esc(name);
  const cell = (i, k, label, attrs) => `<input id="f-${g}-${i}-${k}" data-path="${p}.sets.${i}.${k}" value="${esc(x.sets[i][k])}" aria-label="${label}, set ${i + 1}, ${what}" ${attrs}>`;
  const before = (i) => { const s = last?.entry.sets[i]; return !last ? '' : `<span class="was">${s ? setText({ ...s, rest: null }, last.entry) : '–'}</span>`; };
  const sets = isActivity(x) ? `<div class="two">${unit === 'cardio' ? `${f('Distance', p + '.far', x.far, any)}<label>In<select id="f-dist-${g}" data-path="${p}.dist"><option value="km">km</option><option value="m" ${x.dist === 'm' ? 'selected' : ''}>metres</option></select></label>` : ''}${f('Minutes', p + '.mins', x.mins, any)}</div>${last ? `<p class="dim">Last time, ${fmt(last.date)}: ${setsText(last.entry)}</p>` : ''}`
    : `<div class="grid" style="--c:${1 + !!load + !!last}"><div class="line head"><span>Set</span><span>${unit === 'timed' ? 'Seconds' : 'Reps'}</span>${load ? `<span>${load}</span>` : ''}${last ? `<span>Last time<br><small>${fmt(last.date)}</small></span>` : ''}</div>
      ${x.sets.map((_, i) => `<div class="line"><strong>${i + 1}</strong>${cell(i, 'reps', unit === 'timed' ? 'Seconds' : 'Reps', 'required maxlength="20" autocomplete="off"')}${load ? cell(i, 'kg', load, any) : ''}${before(i)}</div>`).join('')}</div>
      ${past ? '' : `<div class="row"><button type="button" class="btn small plain" data-do="addSet" data-g="${g}">Add set</button>${x.sets.length > 1 ? `<button type="button" class="btn small plain" data-do="dropSet" data-g="${g}">Remove set ${x.sets.length}</button>` : ''}</div>`}`;
  const link = (act, label) => `<button type="button" class="link" data-do="${act}" data-g="${g}">${label}</button>`;
  const links = [!past && x.sets.length > 1 && link('fillSets', 'Copy set 1 to all'), !past && load && last?.entry.sets.some((s) => s.kg != null) && (last.entry.unit ?? '') === unit && link('useLast', 'Use last weights'), last && link('history', 'See history')].filter(Boolean);
  const used = [x.rest && `rest ${esc(x.rest)}`, unit && UNITS[unit][0].toLowerCase(), x.note && 'note'].filter(Boolean).join(', ');
  return `<section class="lift"><div class="between"><h3>${what}${x.variation ? ` <small>${esc(x.variation)}</small>` : ''}</h3>${past ? '' : rm(g, null, what)}</div>
    ${sets}${last ? '' : `<p class="dim">${esc(first)} has not logged this yet.</p>`}${links.length ? `<div class="row links">${links.join('')}</div>` : ''}
    <details class="fold opts" data-opts="${g}" ${x.open ? 'open' : ''}><summary><span>More options <span class="dim">${used || 'rest, note, other ways to set it'}</span></span></summary><div class="stackd" style="gap:14px"><p class="dim">All optional. Sets, reps and weight are enough on their own.</p>
      <div class="cols" style="gap:14px">${isActivity(x) ? '' : f('Rest between sets', p + '.rest', x.rest, 'maxlength="20" placeholder="60 sec"')}${f(`Note for ${esc(first)}`, p + '.note', x.note, 'maxlength="300"')}<label>Set the target as<select id="f-unit-${g}" data-path="${p}.unit">${Object.entries(UNITS).map(([k, [l]]) => `<option value="${k}" ${k === unit ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${f('Variation', p + '.variation', x.variation, 'maxlength="40" list="variations" placeholder="Narrow grip"')}</div>
      ${past ? '' : `<div><button type="button" class="btn small plain" data-do="pick" data-swap="${g}">Swap for another exercise</button></div>`}</div></details></section>`;
}

// One weekday of one week of a client's plan. Unsaved changes stay in `edits` and `heads`, so a coach can move around the week.
function dayEditor(c, r, kind, week, wd, copyFrom, exercises, reuse, longAgo) {
  const meal = kind === 'meal', word = meal ? 'meal' : 'workout', plan = meal ? planAt(r.mealPlans, week) : weekPlan(r.workoutPlans, week), base = `client-${c.id}-${PART[kind]}`, headKey = `${c.id}-${kind}-${week}`, keyOf = (d) => `${headKey}-${d}`;
  const now = monday(today()), past = week < now, own = plan?.week === week, first = c.name.split(' ')[0];
  const saved = (d) => (meal ? { meals: mealsOn(plan, d) } : (plan?.days.find((x) => x.weekdays[0] === d) ?? { name: '', exercises: [] }));
  draft = edits.get(keyOf(wd)) ?? { key: keyOf(wd), headKey, kind, id: c.id, week, wd, also: [], day: structuredClone(saved(wd)) };
  draft.head = heads.get(headKey) ?? { name: plan?.name ?? '', notes: plan?.notes ?? '' };
  if (!meal) {
    // What the pickers offer: the coach's exercises, days kept for this client, and other days from their recent weeks.
    const date = plus(week, wd), logs = [...longAgo, ...r.workouts], names = new Set(reuse.map((d) => d.name.toLowerCase()));
    const recent = r.workoutPlans.flatMap((p) => p.days.map((d) => ({ name: d.name, exercises: d.exercises, date: plus(p.week, d.weekdays[0] ?? 0) }))).filter((d) => d.date !== date).sort((a, b) => (a.date < b.date ? 1 : -1))
      .filter((d) => !names.has(d.name.toLowerCase()) && names.add(d.name.toLowerCase())).slice(0, 12);
    Object.assign(draft, { list: exercises, reuse, recent, client: first, last: draft.day.exercises.map((x) => lastTime(logs, x, date)) });
  }
  const D = draft.day, rows = meal ? D.meals : D.exercises, any = meal ? plan?.meals.length : plan?.days.length;
  const f = (label, path, v, attrs = '') => `<label>${label}<input id="f-${path.replaceAll('.', '-')}" data-path="${path}" value="${esc(v)}" ${attrs}></label>`;
  const num = 'type="number" inputmode="decimal" min="0" step="any"';
  const rm = (g, i, what) => `<button type="button" class="x" data-do="rm" data-g="${g}" ${i == null ? '' : `data-i="${i}"`} aria-label="Remove ${what}">×</button>`;
  const strip = `<ol class="days">${WD.map((l, d) => { const s = saved(d), k = total(meal ? s.meals.flatMap((m) => m.items) : [], 'kcal'), on = (meal ? s.meals : s.exercises).length; return `<li><a href="#${base}-${week}-${d}" class="${on ? 'on' : ''}" ${d === wd ? 'aria-current="true"' : ''} aria-label="${DAYS[d]}"><strong>${l}</strong><span>${edits.has(keyOf(d)) ? 'Edited' : meal ? (on ? n(Math.round(k)) : '–') : on ? 'Train' : 'Rest'}</span>${!meal && on ? `<em>${esc(s.name)}</em>` : meal && on ? '<em>kcal</em>' : ''}</a></li>`; }).join('')}</ol>`;
  const body = meal ? rows.map((m, g) => `<div class="block"><div class="between" style="align-items:end"><div class="two" style="flex:1">${f('Meal', `meals.${g}.name`, m.name, 'required maxlength="60" placeholder="Breakfast"')}${f('Time', `meals.${g}.time`, m.time, 'maxlength="20" placeholder="8:00"')}</div>${rm(g, null, 'meal')}</div>
      ${m.items.map((x, i) => { const p = `meals.${g}.items.${i}`; return `<div class="item food">${f('Food', p + '.food', x.food, 'required maxlength="120"')}${f('Amount', p + '.amount', x.amount, 'maxlength="40"')}${f('kcal', p + '.kcal', x.kcal, num)}${f('Protein', p + '.protein', x.protein, num)}${f('Carbs', p + '.carbs', x.carbs, num)}${f('Fat', p + '.fat', x.fat, num)}${rm(g, i, 'food')}</div>`; }).join('')}
      <div class="between" style="flex-wrap:wrap"><button type="button" class="btn small plain" data-do="add" data-g="${g}">Add food</button><span class="dim" data-sum="${g}">${macros(m.items)}</span></div></div>`).join('')
    : rows.length ? `<div class="panel">${f('Name this day', 'name', D.name, 'maxlength="60" placeholder="Chest day"')}</div>${rows.map((x, g) => exerciseCard(x, g, { f, rm, first, past, name: exercises.find((e) => e.id === Number(x.lib))?.name ?? x.name, last: draft.last[g] })).join('')}` : '';
  const others = WD.map((l, d) => [l, d]).filter(([, d]) => d !== wd), nextDay = wd < 6 ? wd + 1 : null, sources = copyFrom[kind].filter((p) => p.id !== plan?.id);
  const before = !meal && !past && !plan && r.workoutPlans.filter((p) => p.week < week && p.days.length).at(-1), dirty = [0, 1, 2, 3, 4, 5, 6].some((d) => edits.has(keyOf(d)));
  const status = past ? 'This week has finished, so it can only be viewed.' : !meal ? (plan ? '' : 'Nothing planned for this week yet.') : !plan ? '' : own ? 'Later weeks repeat this plan until you change them.' : `Repeats ${plan.name ? `“${esc(plan.name)}”` : 'the plan'}${plan.week ? ` from the week of ${fmt(plan.week)}` : ''}. Saving a change here starts a new plan from this week.`;
  const blank = !meal && !rows.length && !saved(wd).exercises.length && !heads.has(headKey); // nothing to save or spread yet
  const head = `<div class="cols" style="gap:14px 20px"><label>${meal ? 'Meal plan name' : 'Workout plan name'}<input id="h-name" data-head="name" maxlength="80" value="${esc(draft.head.name)}" placeholder="${meal ? 'Lean week 1' : 'Strength block 1'}"></label><label>Note for ${esc(first)} <small>optional, shown with the whole week</small><input id="h-notes" data-head="notes" maxlength="2000" value="${esc(draft.head.notes)}"></label></div>`;
  return `<div class="stackd" style="gap:26px"><div><div class="between"><a class="arrow" href="#${base}-${plus(week, -7)}-${wd}" aria-label="Previous week">${NEXT}</a><h2 style="margin:0;text-align:center">${week === now ? 'This week' : week === plus(now, 7) ? 'Next week' : `${fmt(week)} to ${fmt(plus(week, 6))}`}</h2><a class="arrow" href="#${base}-${plus(week, 7)}-${wd}" aria-label="Next week">${NEXT}</a></div>${status ? `<p class="dim" style="text-align:center">${status}</p>` : ''}</div>
    ${before && !dirty ? `<form class="panel between copy" data-form="copyPlan" data-id="${c.id}" data-kind="workout" data-week="${week}" data-any="" data-name="${esc(c.name)}"><input type="hidden" name="from" value="${before.id}"><span><strong>Start with ${before.week === plus(week, -7) ? "last week's" : `the week of ${fmt(before.week)}'s`} workouts?</strong><br><span class="dim">Copies them here for you to change. Or build the week day by day below.</span></span><button class="btn plain">Copy them</button></form>` : ''}${meal ? '' : `<datalist id="variations">${VARIATIONS.map((v) => `<option value="${v}">`).join('')}</datalist>`}<form data-form="day"><fieldset ${past ? 'disabled' : ''}><div class="stackd" style="gap:22px">
      ${meal ? head : ''}
      ${strip}<h2 style="margin:0">${DAYS[wd]}</h2>${rows.length ? body : `<div class="empty"><h3>${meal ? 'No meals planned' : 'Rest day'}</h3>${past ? '' : `<p class="dim">${meal ? `Add ${esc(first)}'s meals for ${DAYS[wd]}.` : 'Add exercises, or reuse a workout you already made.'}</p>`}</div>`}
      ${past ? '' : `<div class="row"><button type="button" class="btn ${meal || rows.length ? 'plain' : ''}" data-do="${meal ? 'add' : 'pick'}">${meal ? 'Add meal' : 'Add exercises'}</button>${meal ? '' : `${reuse.length || draft.recent.length ? '<button type="button" class="btn plain" data-do="reuse">Use a saved or recent workout</button>' : ''}<button type="button" class="link" data-do="pick" data-unit="cardio">Add cardio or recovery</button>`}${rows.length ? `<button type="button" class="link" data-do="clearDay">${meal ? 'Clear this day' : 'Make it a rest day'}</button>` : ''}</div>
      ${meal || !rows.length ? '' : `<label class="keep"><input type="checkbox" data-keep ${draft.keep ? 'checked' : ''}><span>Keep this as one of ${esc(first)}'s saved workouts<br><small>Then you can drop it into any other day or week.</small></span></label>`}
      ${blank ? '' : `<div role="group" aria-label="Also use on"><div class="lbl">Also use this on</div><div class="wdays">${others.map(([l, d]) => `<button type="button" data-do="also" data-d="${d}" aria-pressed="${draft.also.includes(d)}">${l}</button>`).join('')}</div><p class="dim" style="margin-top:6px">Saving replaces what is on the days you pick.</p></div>
      <div class="save"><p class="err" role="alert"></p><div class="row"><button class="btn">Save ${[wd, ...draft.also].sort().map((d) => WD[d]).join(', ')}</button>${nextDay ? `<button class="btn plain" value="next">Save, then ${WD[nextDay]}</button>` : ''}${edits.has(draft.key) || heads.has(headKey) ? '<button type="button" class="link" data-do="undoDay">Undo</button>' : ''}</div>${meal ? `<p data-sum="all">${macros(rows.flatMap((m) => m.items))}</p>` : ''}</div>`}`}${meal ? '' : `<details class="fold panel"><summary><span>Week name and note <span class="dim">${esc(draft.head.name) || 'optional'}</span></span></summary>${head}</details>`}</div></fieldset></form>
    ${sources.length && !past ? (meal ? `<form class="panel" data-form="copyPlan" data-id="${c.id}" data-kind="${kind}" data-week="${week}" data-any="${any ? 1 : ''}" data-name="${esc(c.name)}"><label>Start from another plan <small>copies the whole week</small><select id="from" name="from">${sources.map((p) => `<option value="${p.id}">${esc([p.own ? c.name : p.client || 'Saved plan', p.name, p.week && `week of ${fmt(p.week)}`].filter(Boolean).join(', '))}</option>`).join('')}</select></label><button class="btn plain">Copy into this week</button></form>` : `<details class="fold panel"><summary>Copy a whole week from another week or client</summary>${`<form data-form="copyPlan" data-id="${c.id}" data-kind="${kind}" data-week="${week}" data-any="${any ? 1 : ''}" data-name="${esc(c.name)}"><label>Start from another plan <small>copies the whole week</small><select id="from" name="from">${sources.map((p) => `<option value="${p.id}">${esc([p.own ? c.name : p.client || 'Saved plan', p.name, p.week && `week of ${fmt(p.week)}`].filter(Boolean).join(', '))}</option>`).join('')}</select></label><button class="btn plain">Copy into this week</button></form>`}</details>`) : ''}</div>`;
}
const touch = () => { if (draft) edits.set(draft.key, draft); };

/* ---------- routing ---------- */
async function render({ keep = false } = {}) {
  const mine = ++view;
  paint(S.brand);
  if (!S.user || S.user.mustChange) { tabAt = null; if (S.user) firstPassword(); else loginScreen(); return arrive(true); }
  const home = NAV[S.user.role][0][0], hash = location.hash.slice(1) || home;
  const m = /^(client|workout|meals)-(.+)$/.exec(hash), name = hash === 'branding' || NAV[S.user.role].some(([h]) => h === hash) ? hash : m?.[1];
  const ok = NAV[S.user.role].some(([h]) => h === name) || (S.user.role === 'coach' && (m?.[1] === 'client' || name === 'branding'));
  if (!ok) { if (location.hash.slice(1) === home) return; setHash('#' + home); return render(); }
  try {
    const [active, hero, body] = await screens[name](m && name === m[1] ? m[2] : undefined);
    if (mine !== view) return;
    shell(hero, body, active);
    arrive(!keep);
    if (!keep) scrollTo({ top: 0, behavior: 'instant' });
  } catch (e) {
    if (mine !== view) return;
    if (e.status === 401) { S.user = null; return render(); }
    shell(title('That did not load'), `<p class="empty">${esc(e.message)} <button class="btn" data-do="retry">Try again</button></p>`, name);
  }
}
// Some embedded frames refuse history changes; a plain hash change does the same job there.
const setHash = (h) => { try { window.history.replaceState(null, '', location.pathname + h); } catch { location.hash = h; } };
const go = (h) => { if (location.hash === '#' + h) render(); else location.hash = h; };

/* ---------- dialogs ---------- */
const dlg = $('#dlg');
const open = (html) => { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); };
let onYes = null;
function ask(q, detail, yes, fn) {
  onYes = fn;
  open(`<h2 id="dlg-title">${esc(q)}</h2><p>${esc(detail)}</p><p class="err" role="alert"></p><div class="row" style="margin-top:20px"><button class="btn" data-do="yes">${esc(yes)}</button><button class="btn plain" data-do="close">Cancel</button></div>`);
}
function showLogin(c, isCoach) {
  const link = window.PT_API ? `your-domain/p/${c.slug}` : `${location.origin}/p/${c.slug}`;
  const msg = `Hi ${c.name.split(' ')[0]}, your ${isCoach ? 'coach account' : 'training app'} is ready.\n\nLog in: ${link}\nEmail: ${c.email}\nTemporary password: ${c.password}\n\nYou will choose your own password the first time you log in.`;
  open(`<h2 id="dlg-title">Send ${esc(c.name)} their login</h2><p>This password is shown only once. The app does not send emails yet, so copy this and send it yourself.</p><p class="cred" id="msg" style="margin-block:16px">${esc(msg)}</p><div class="row"><button class="btn" data-do="copy">Copy message</button><button class="btn plain" data-do="close">Done</button></div>`);
}
const goalFields = (g = {}) => `<div class="two"><label>Steps a day<input id="stepGoal" name="stepGoal" type="number" inputmode="numeric" min="0" max="100000" value="${esc(g.steps ?? '')}"></label><label>Cardio a week (min)<input id="cardioGoal" name="cardioGoal" type="number" inputmode="numeric" min="0" max="3000" value="${esc(g.cardio ?? '')}"></label><label>Target weight (kg)<input id="targetKg" name="targetKg" type="number" inputmode="decimal" step="0.1" min="25" max="400" value="${esc(g.kg ?? '')}"></label></div>`;
const noteField = (notes = '') => `<label>Private notes <small>only you see these</small><textarea id="cnotes" name="notes" maxlength="2000">${esc(notes)}</textarea></label>`;
const formEnd = (l) => `<p class="err" role="alert"></p><div class="row"><button class="btn">${l}</button><button type="button" class="btn plain" data-do="close">Cancel</button></div></form>`;

/* ---------- actions ---------- */
const pickRow = (e, type) => `<li><label><input type="${type}" name="pick" value="${e.id}"><span class="grow">${esc(e.name)}</span></label></li>`;
function findPick(v) {
  const q = v.trim().toLowerCase(), rows = [...dlg.querySelectorAll('.picks li')], add = $('[data-do=newPick]', dlg);
  for (const li of rows) li.hidden = !li.textContent.toLowerCase().includes(q);
  add.hidden = !q || rows.some((li) => li.textContent.trim().toLowerCase() === q); add.textContent = `Add “${v.trim()}” to your exercises`;
}
const completed = () => { toast('Workout complete'); go(`workout-${W.date}-${W.idx}`); };
const act = {
  async logout() { await api('logout'); edits.clear(); heads.clear(); S.user = null; if (!slug && !window.PT_API) S.brand = null; setHash(''); render(); },
  retry: () => render(),
  close: () => dlg.close(),
  async yes() { await onYes(); dlg.close(); },
  async copy() { try { await navigator.clipboard.writeText($('#msg').textContent); toast('Copied'); } catch { getSelection().selectAllChildren($('#msg')); toast('Press copy on your keyboard'); } },
  // Ticks a meal on or off, then moves the day's totals from where they were.
  async meal(b) {
    const id = b.dataset.id, done = !M.eaten(M.list.find((m) => m.id === id)), box = $(`.check[data-id="${CSS.escape(id)}"]`), was = Object.fromEntries([...document.querySelectorAll('[data-part]')].map((e) => [e.dataset.part, e.dataset.v]));
    if (dlg.open) dlg.close();
    box.setAttribute('aria-pressed', done);
    try { await Promise.all([new Promise((ok) => setTimeout(ok, 320)), api('client.toggleMeal', { mealId: id, date: M.date, done })]); } catch (e) { box.setAttribute('aria-pressed', !done); throw e; }
    await render({ keep: true });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const e of document.querySelectorAll('[data-part]')) {
      const [from, to] = [was[e.dataset.part] ?? 0, e.dataset.v];
      e.animate(e.dataset.part === 'kcal' ? [{ strokeDashoffset: 100 - from }, { strokeDashoffset: 100 - to }] : [{ width: `${from}%` }, { width: `${to}%` }], { duration: 700, easing: 'cubic-bezier(.22, .8, .26, 1)' });
    }
  },
  openMeal(b) {
    const m = M.list.find((x) => x.id === b.dataset.id), done = M.eaten(m), facts = [['kcal', 'kcal', ''], ...MACROS.map(([k, l]) => [k, l, ' g'])].filter(() => m.items.some((i) => i.kcal || i.protein || i.carbs || i.fat));
    open(`<div class="between"><div>${m.time ? `<p class="dim">${esc(m.time)}</p>` : ''}<h2 id="dlg-title" style="margin:0">${esc(m.name)}</h2></div><button class="x" data-do="close" aria-label="Close">×</button></div>
      ${facts.length ? `<dl class="tiles">${facts.map(([k, l, u]) => `<div><dt>${l}</dt><dd>${n(Math.round(total(m.items, k)))}${u}</dd></div>`).join('')}</dl>` : ''}
      <h3 style="margin-top:22px">Ingredients</h3><ul class="lines" style="margin-top:10px">${m.items.map((i) => `<li class="between"><span>${esc(i.food)}${i.amount ? `<br><span class="dim">${esc(i.amount)}</span>` : ''}</span>${i.kcal ? `<span class="num dim">${n(Math.round(i.kcal))} kcal</span>` : ''}</li>`).join('')}</ul>
      ${M.later ? '' : `<button class="btn ${done ? 'plain' : ''}" style="width:100%;margin-top:22px" data-do="meal" data-id="${esc(m.id)}">${done ? 'Mark as not eaten' : 'Mark as eaten'}</button>`}`);
  },
  exercise(b) {
    const x = W.day.exercises.find((e) => e.id === b.dataset.id), same = (w) => w.date === W.date && w.day_id === W.day.id;
    const saved = W.r.workouts.find(same)?.entries.find((e) => e.id === x.id), past = W.r.workouts.filter((w) => w.date < W.date && sameLift(w, x)?.sets.length).at(-1), last = past && sameLift(past, x), alike = (last?.unit ?? '') === (x.unit ?? '') ? last?.sets ?? [] : [];
    const vals = drafts.get(x.id) ?? (((saved?.unit ?? '') === (x.unit ?? '') && saved?.sets) || []), later = W.date > today(), secs = /min/.test(x.rest) ? parseFloat(x.rest) * 60 : parseInt(x.rest);
    // The boxes follow the target the coach set. Each one: key, heading, what a screen reader says, hint for a set.
    const targets = x.sets, activity = isActivity(x);
    const mins = ['mins', 'Minutes', 'Minutes', () => x.mins];
    const cols = x.unit === 'mobility' ? [mins] : x.unit === 'cardio' ? [['far', `Distance (${x.dist})`, `Distance in ${x.dist}`, () => x.far], mins]
      : [loadLabel(x) && ['kg', loadLabel(x), loadLabel(x), (i) => targets[i]?.kg ?? (alike[i] ?? alike.at(-1))?.kg], ['reps', x.unit === 'timed' ? 'Seconds' : 'Reps', x.unit === 'timed' ? 'Seconds held' : 'Reps', (i) => parseInt(targets[i]?.reps) || ''], ['rest', 'Rest (sec)', 'Rest in seconds', () => secs || '']].filter(Boolean);
    const box = ([k, , label, hint], i) => { const dec = k === 'kg' || k === 'far'; return `<input id="s${i}-${k}" data-k="${k}" type="number" inputmode="${dec ? 'decimal' : 'numeric'}" min="0" step="${dec ? 'any' : 1}" value="${esc(vals[i]?.[k] ?? '')}" placeholder="${esc(hint(i) ?? '')}" aria-label="${label}${activity ? '' : `, set ${i + 1}`}">`; };
    const count = activity ? 1 : Math.max(targets.length, vals.length), what = `${activity ? '' : `${plural(setCount(x), 'set')} of `}${aim(x)}${x.rest ? `, rest ${esc(x.rest)}` : ''}`;
    open(`<div class="between"><h2 id="dlg-title" style="margin:0">${called(x)}</h2><button class="x" data-do="close" aria-label="Close">×</button></div>
      ${what ? `<p>${what}</p>` : ''}${x.note ? `<p class="dim">${esc(x.note)}</p>` : ''}${x.video ? `<p><a href="${esc(x.video)}" target="_blank" rel="noopener noreferrer">Watch how</a></p>` : ''}${last ? `<p class="dim">Last time, ${fmt(past.date)}: ${setsText(last)}</p>` : ''}
      ${later ? `<p class="panel" style="margin-top:16px">You can log this on ${fmt(W.date, { weekday: 'long', day: 'numeric', month: 'long' })}.</p>` : `<form data-form="exercise" data-id="${esc(x.id)}" style="margin-top:14px"><div class="sets" style="--k:${cols.length}"><div class="set dim ${activity ? 'one' : ''}">${activity ? '' : '<span>Set</span>'}${cols.map((c) => `<span>${c[1]}</span>`).join('')}</div>
      ${Array.from({ length: count }, (_, i) => `<div class="set ${activity ? 'one' : ''}" data-set>${activity ? '' : `<strong>${i + 1}</strong>`}${cols.map((c) => box(c, i)).join('')}</div>`).join('')}</div>
      ${count > 1 ? '<div><button type="button" class="link" data-do="sameSets">Copy set 1 to the other sets</button></div>' : ''}<p class="err" role="alert"></p><button class="btn">${saved ? 'Save changes' : 'Save and mark complete'}</button>${saved ? `<button type="button" class="link" data-do="undoExercise" data-id="${esc(x.id)}">Mark as not done</button>` : ''}</form>`}`);
  },
  // Takes the exercise off the log, but keeps the numbers in its box in case it was a slip.
  async undoExercise(b) { const id = b.dataset.id, sets = readSets(); await api('client.logExercise', { date: W.date, dayId: W.day.id, exerciseId: id, sets: [] }); drafts.set(id, sets.some((x) => Object.values(x).some(Boolean)) ? sets : null); dlg.close(); render({ keep: true }); },
  finish(b) {
    const left = Number(b.dataset.left), run = async () => { await api('client.finishWorkout', { date: W.date, dayId: W.day.id, done: true }); completed(); };
    if (left) ask('Complete this workout?', `${plural(left, 'exercise')} ${left === 1 ? 'is' : 'are'} not marked complete. You can still add ${left === 1 ? 'it' : 'them'} afterwards.`, 'Complete workout', run); else return run();
  },
  async reopen() { await api('client.finishWorkout', { date: W.date, dayId: W.day.id, done: false }); render({ keep: true }); },
  exerciseBox(id, name, video) { open(`<h2 id="dlg-title">${id ? 'Edit exercise' : 'New exercise'}</h2><form data-form="exerciseSave" data-id="${esc(id ?? '')}"><label>Name<input id="exn" name="name" maxlength="80" required value="${esc(name)}"></label><label>Video link <small>optional, clients can tap to watch</small><input id="exv" name="video" type="url" placeholder="https://" value="${esc(video)}"></label>${formEnd('Save')}`); },
  editExercise(b) { act.exerciseBox(b.dataset.id, b.dataset.name, b.dataset.video); },
  removeExercise(b) { ask(`Remove ${b.dataset.name}?`, 'It leaves your list. Plans that already use it keep it.', 'Remove', async () => { await api('coach.removeExercise', { id: b.dataset.id }); render({ keep: true }); }); },
  sameSets() { const [a, ...rest] = document.querySelectorAll('#dlg [data-set]'); for (const r of rest) for (const i of r.querySelectorAll('input')) i.value = $(`[data-k=${i.dataset.k}]`, a).value; drafts.set($('#dlg form').dataset.id, readSets()); },
  delLog(b) { ask('Delete this entry?', b.getAttribute('aria-label').replace('Delete ', ''), 'Delete', async () => { await api('client.deleteLog', { kind: b.dataset.kind, id: b.dataset.id }); render({ keep: true }); }); },
  addClient() { open(`<h2 id="dlg-title">Add client</h2><form data-form="addClient"><label>Name<input id="cname" name="name" maxlength="80" required></label><label>Email address<input id="cemail" name="email" type="email" required></label>${goalFields({ steps: 10000, cardio: 90 })}${noteField()}<p class="dim">Next, open the client to write their workout and meal plan.</p>${formEnd('Create login')}`); },
  async editClient(b) {
    const { client: c } = await api('coach.client', { id: b.dataset.id });
    open(`<h2 id="dlg-title">Edit ${esc(c.name)}</h2><form data-form="saveClient" data-id="${c.id}"><label>Name<input id="cname" name="name" maxlength="80" required value="${esc(c.name)}"></label><label>Email address <small>used to log in</small><input id="cemail" name="email" type="email" required value="${esc(c.email)}"></label>${noteField(c.notes)}${formEnd('Save')}`);
  },
  addCoach() { open(`<h2 id="dlg-title">Add coach</h2><form data-form="addCoach"><label>Business name <small>what clients see</small><input id="bname" name="brand" maxlength="60" required></label><label>Coach's name<input id="cname" name="name" maxlength="80" required></label><label>Email address<input id="cemail" name="email" type="email" required></label><label>Brand colour<input id="ccolor" name="color" type="color" value="#1f4fd8"></label>${formEnd('Create login')}`); },
  reset(b) { ask(`Make a new password for ${b.dataset.name}?`, 'Their current password stops working and they are logged out everywhere.', 'Make new password', async () => { const c = await api(b.dataset.op, { id: b.dataset.id }); setTimeout(() => { showLogin(c, b.dataset.op.startsWith('owner')); render({ keep: true }); }); }); },
  async pauseClient(b) { await api('coach.setClientActive', { id: b.dataset.id, active: !!b.dataset.on }); toast(b.dataset.on ? 'They can log in again' : 'Paused. They can no longer log in.'); render({ keep: true }); },
  deleteClient(b) { ask(`Delete ${b.dataset.name}?`, 'This removes their login and everything they have logged. It cannot be undone.', 'Delete for good', async () => { await api('coach.deleteClient', { id: b.dataset.id }); go('clients'); }); },
  pauseCoach(b) { const run = async () => { await api('owner.setCoachActive', { id: b.dataset.id, active: !!b.dataset.on }); render({ keep: true }); }; if (b.dataset.on) return run(); ask(`Pause ${b.dataset.name}?`, 'The coach and all their clients are logged out until you resume it. Nothing is deleted.', 'Pause', run); },
  add(b) {
    const d = draft.day;
    if (b.dataset.g == null) d.meals.push(newMeal()); else d.meals[b.dataset.g].items.push(newFood());
    touch(); render({ keep: true });
  },
  // Picks exercises by name: several at once, one to swap in, or cardio. A name that is not in the list yet can be added on the spot.
  pick(b) {
    const { swap, unit } = b.dataset, day = DAYS[draft.wd], type = swap == null ? 'checkbox' : 'radio';
    open(`<h2 id="dlg-title">${swap != null ? 'Swap for' : unit ? 'Add cardio or recovery' : 'Choose exercises'}</h2><form data-form="pick" data-swap="${swap ?? ''}" data-unit="${unit ?? ''}" data-type="${type}"><label>Search, or type a new one<input id="find" type="search" data-find autocomplete="off" maxlength="80" placeholder="${unit ? 'Bike' : 'Bench press'}"></label>
      <button type="button" class="btn small plain" data-do="newPick" hidden></button><ul class="picks">${draft.list.filter((e) => e.active).map((e) => pickRow(e, type)).join('')}</ul>${formEnd(swap != null ? 'Swap' : `Add to ${day}`)}`);
    $('#find').focus();
  },
  async newPick() {
    const name = $('#find').value.trim(), { id } = await api('coach.saveExercise', { name }), type = $('#dlg form').dataset.type;
    draft.list.push({ id, name, active: true });
    $('.picks').insertAdjacentHTML('afterbegin', pickRow({ id, name }, type));
    const box = $('.picks input'); box.checked = true; box.dataset.at = ++ticks;
    $('#find').value = ''; findPick('');
  },
  reuse() {
    const row = (d, kind, i) => `<li class="between"><button type="button" class="go" data-do="useDay" data-kind="${kind}" data-i="${i}"><span class="grow"><h3>${esc(d.name)}</h3><span class="dim">${d.date ? `${fmt(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}. ` : ''}${d.exercises.map((x) => esc(x.name)).join(', ')}</span></span>${NEXT}</button>${kind === 'reuse' ? `<button type="button" class="x" data-do="removeSaved" data-i="${i}" aria-label="Remove ${esc(d.name)}">×</button>` : ''}</li>`;
    const list = (h, kind) => (draft[kind].length ? `<p class="lbl dim" style="margin:22px 0 10px">${h}</p><ul class="lines">${draft[kind].map((d, i) => row(d, kind, i)).join('')}</ul>` : '');
    open(`<div class="between"><h2 id="dlg-title" style="margin:0">Use a workout</h2><button class="x" data-do="close" aria-label="Close">×</button></div><p>It ${draft.day.exercises.length ? 'replaces what is on' : 'goes on'} ${DAYS[draft.wd]} as a copy, so you can change it freely.</p>${list(`${esc(draft.client)}'s saved workouts`, 'reuse')}${list('Recently used', 'recent')}`);
  },
  useDay(b) {
    const d = structuredClone(draft[b.dataset.kind][b.dataset.i]);
    Object.assign(draft.day, { name: d.name, exercises: d.exercises.map(({ id: _, ...x }) => x) });
    touch(); dlg.close(); toast('Added. Change what you need, then save.'); render({ keep: true });
  },
  removeSaved(b) { const d = draft.reuse[b.dataset.i]; ask(`Remove ${d.name} from saved workouts?`, 'Days already planned with it stay as they are.', 'Remove', async () => { await api('coach.removeSavedDay', { id: draft.id, saved: d.id }); render({ keep: true }); }); },
  async history(b) {
    const x = draft.day.exercises[b.dataset.g], { times } = await api('coach.history', { id: draft.id, lib: x.lib }), name = draft.list.find((e) => e.id === Number(x.lib))?.name ?? x.name;
    open(`<div class="between"><h2 id="dlg-title" style="margin:0">${esc(name)}</h2><button class="x" data-do="close" aria-label="Close">×</button></div><p>What ${esc(draft.client)} has logged, newest first.</p><ul class="lines" style="margin-top:14px">${times.map(({ date, entry }) => `<li><h3>${nice(date)}${entry.variation ? ` <small>${esc(entry.variation)}</small>` : ''}</h3>${isActivity(entry) ? `<span>${setsText(entry)}</span>` : `<ol class="did">${entry.sets.map((s, i) => `<li><span class="dim">Set ${i + 1}</span> ${setText({ ...s, rest: null }, entry)}</li>`).join('')}</ol>`}</li>`).join('')}</ul>`);
  },
  addSet(b) { const s = draft.day.exercises[b.dataset.g].sets; if (s.length >= 20) return toast('20 sets is the most'); s.push({ ...s.at(-1) }); touch(); render({ keep: true }); },
  dropSet(b) { draft.day.exercises[b.dataset.g].sets.pop(); touch(); render({ keep: true }); },
  fillSets(b) { const x = draft.day.exercises[b.dataset.g]; x.sets = x.sets.map(() => ({ ...x.sets[0] })); touch(); render({ keep: true }); },
  useLast(b) { const g = b.dataset.g, did = draft.last[g].entry.sets; draft.day.exercises[g].sets.forEach((s, i) => { s.kg = (did[i] ?? did.at(-1)).kg ?? s.kg; }); touch(); render({ keep: true }); },
  rm(b) { const d = draft.day, list = draft.kind === 'workout' ? d.exercises : d.meals; if (b.dataset.i == null) list.splice(b.dataset.g, 1); else list[b.dataset.g].items.splice(b.dataset.i, 1); touch(); render({ keep: true }); },
  clearDay() { if (draft.kind === 'workout') draft.day.exercises = []; else draft.day.meals = []; touch(); render({ keep: true }); },
  also(b) { const d = Number(b.dataset.d); draft.also = draft.also.includes(d) ? draft.also.filter((x) => x !== d) : [...draft.also, d]; touch(); render({ keep: true }); },
  undoDay() { edits.delete(draft.key); heads.delete(draft.headKey); render({ keep: true }); },
};

async function squareLogo(file) {
  const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  const img = new Image(); img.src = url;
  try { await img.decode(); } catch { throw new Error('That file could not be read as an image.'); }
  const c = document.createElement('canvas'), k = 256 / Math.max(img.width, img.height); c.width = c.height = 256;
  c.getContext('2d').drawImage(img, (256 - img.width * k) / 2, (256 - img.height * k) / 2, img.width * k, img.height * k);
  return c.toDataURL('image/png');
}

const submit = {
  async login(d) { Object.assign(S, await api('login', d)); setHash(''); render(); },
  async password(d) { const first = S.user.mustChange; Object.assign(S, await api('changePassword', d)); if (!first) toast('Password changed'); render(); },
  async steps(d) { await api('client.logSteps', d); toast('Steps saved'); render({ keep: true }); },
  async weight(d) { await api('client.logWeight', d); toast('Weight saved'); render({ keep: true }); },
  async cardio(d) { await api('client.logCardio', d); toast('Cardio added'); render({ keep: true }); },
  async exercise(d, f) { const { complete } = await api('client.logExercise', { date: W.date, dayId: W.day.id, exerciseId: f.dataset.id, sets: readSets(), done: true }); drafts.set(f.dataset.id, null); dlg.close(); if (complete) completed(); else { toast('Exercise complete'); render({ keep: true }); } },
  async note(d) { await api('client.workoutNote', { date: W.date, dayId: W.day.id, notes: d.notes }); toast('Note saved'); },
  async day(d, f, by) {
    const { key, headKey, kind, id, week, wd, also, day, head, keep } = draft, weekdays = [wd, ...also], body = kind === 'meal' ? { meals: day.meals } : { workout: day };
    await api('coach.saveDay', { id, kind, week, weekdays, name: head.name, notes: head.notes, keep, ...body });
    edits.delete(key); heads.delete(headKey); for (const x of also) edits.delete(`${headKey}-${x}`);
    toast(`${weekdays.sort().map((x) => WD[x]).join(', ')} saved`);
    if (by === 'next') { place = ''; go(`client-${id}-${PART[kind]}-${week}-${wd + 1}`); } else render({ keep: true });
  },
  pick(d, f) {
    const { swap, unit } = f.dataset, picks = [...f.querySelectorAll('.picks :checked')].sort((a, b) => a.dataset.at - b.dataset.at), day = draft.day;
    if (!picks.length) { const found = [...f.querySelectorAll('.picks li:not([hidden]) input')]; if (found.length === 1) picks.push(found[0]); }
    if (!picks.length) throw new Error('Choose an exercise from the list.');
    if (swap) day.exercises[swap].lib = picks[0].value; else day.exercises.push(...picks.map((p) => newExercise(p.value, unit)));
    touch(); dlg.close(); render({ keep: true });
  },
  async exerciseAdd(d) { await api('coach.saveExercise', d); await render({ keep: true }); $('#exname')?.focus(); },
  async exerciseSave(d, f) {
    await api('coach.saveExercise', { ...d, id: f.dataset.id || undefined });
    dlg.close(); toast('Exercise saved'); render({ keep: true });
  },
  copyPlan(d, f) {
    const { id, kind, week, any, name } = f.dataset, run = async () => { await api('coach.copyPlan', { id, kind, week, from: d.from }); heads.delete(`${id}-${kind}-${week}`); for (const k of [...edits.keys()]) if (k.startsWith(`${id}-${kind}-${week}-`)) edits.delete(k); toast('Plan copied'); render({ keep: true }); };
    if (any) ask(`Replace ${name}'s ${kind} plan for this week?`, kind === 'meal' ? 'The whole week, and later weeks that repeat it, become a copy. The other plan does not change.' : 'Everything on this week is swapped for a copy. The other week does not change.', 'Replace', run); else return run();
  },
  async targets(d, f) { await api('coach.saveTargets', { ...d, id: f.dataset.id }); toast('Targets saved'); render({ keep: true }); },
  async addClient(d) { const c = await api('coach.addClient', d); showLogin(c); render({ keep: true }); },
  async saveClient(d, f) { await api('coach.saveClient', { ...d, id: f.dataset.id }); dlg.close(); toast('Saved'); render({ keep: true }); },
  async addCoach(d) { const c = await api('owner.addCoach', d); showLogin(c, true); render({ keep: true }); },
  async brand(d, f) { const file = f.logo.files[0]; Object.assign(S, await api('coach.saveBrand', { ...d, logo: file ? await squareLogo(file) : d.nologo ? '' : S.brand.logo })); toast('Branding saved'); render({ keep: true }); },
};

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  try { await act[b.dataset.do](b); } catch (x) { const p = dlg.open && $('.err', dlg); if (p) p.textContent = x.message; else toast(x.message); }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('button:not([type=button])', f), err = $('.err', f);
  btn.disabled = true; if (err) err.textContent = '';
  try { await submit[f.dataset.form](Object.fromEntries(new FormData(f)), f, e.submitter?.value); } catch (x) { if (err) err.textContent = x.message; else toast(x.message); } finally { btn.disabled = false; }
});
// The kind of target changes which boxes an exercise has, so give them sensible numbers to start from.
function switchUnit(x) {
  if (isActivity(x)) Object.assign(x, { sets: [], rest: '', dist: x.dist ?? 'km' });
  else if (!x.sets.length) x.sets = Array.from({ length: 3 }, () => newSet(x.unit === 'timed' ? '30' : '10'));
  else if (x.unit === 'timed') for (const s of x.sets) if (s.reps === '10') s.reps = '30';
}
let ticks = 0;
document.addEventListener('toggle', (e) => { const g = e.target.dataset?.opts, x = g && draft?.day.exercises?.[g]; if (x) x.open = e.target.open; }, true);
document.addEventListener('input', async (e) => {
  const t = e.target, path = t.dataset.path;
  if (t.name === 'pick') t.dataset.at = ++ticks;
  if ('find' in t.dataset) findPick(t.value);
  if ('keep' in t.dataset && draft) { draft.keep = t.checked; touch(); }
  if (path && draft) {
    const keys = path.split('.'), last = keys.pop(); keys.reduce((o, k) => o[k], draft.day)[last] = t.value;
    touch();
    if (draft.kind === 'meal') document.querySelectorAll('[data-sum]').forEach((el) => { const m = draft.day.meals; el.textContent = macros(el.dataset.sum === 'all' ? m.flatMap((x) => x.items) : m[el.dataset.sum].items); });
  }
  if (path?.endsWith('.unit')) { switchUnit(draft.day.exercises[path.split('.')[1]]); await render({ keep: true }); document.getElementById(t.id)?.focus({ preventScroll: true }); }
  if (t.dataset.head && draft) { draft.head[t.dataset.head] = t.value; heads.set(draft.headKey, draft.head); }
  if (t.dataset.k) drafts.set(t.closest('form').dataset.id, readSets()); // survives a locked phone
});
let place = '';
addEventListener('hashchange', () => { const p = location.hash.replace(/^(#client-\d+-(?:workouts|meals)).*/, '$1'); render({ keep: p === place }); place = p; });
dlg.addEventListener('close', () => { if ($('[data-form=exercise]', dlg)) render({ keep: true }); });

async function boot() {
  if (slug) {
    const link = Object.assign(document.createElement('link'), { rel: 'manifest', href: `/p/${slug}/manifest.webmanifest` }); document.head.append(link);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'apple-touch-icon', href: `/p/${slug}/icon` }));
    try { S.brand = (await api('brand', { slug })).brand; } catch { /* the plain login still works */ }
  }
  try { Object.assign(S, await api('me')); } catch { /* not logged in */ }
  await render();
}
window.PT = { boot, setSession: async (s) => { edits.clear(); heads.clear(); S = s; setHash(''); if (dlg.open) dlg.close(); await render(); } };
if (!window.PT_API) boot();
