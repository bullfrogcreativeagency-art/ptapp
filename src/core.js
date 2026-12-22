// Every rule about who can see and change what lives here. The web server and the demo both call handle().
import { CLIENT_TABLES } from './schema.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (message, status = 400) => { throw new ApiError(status, message); };

const text = (v, label, max = 120, required = true) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) fail(`${label} is needed.`);
  if (s.length > max) fail(`${label} is too long (${max} characters at most).`);
  return s;
};
const number = (v, label, min, max, { whole = false, required = true } = {}) => {
  if (v === '' || v == null) return required ? fail(`${label} is needed.`) : null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) fail(`${label} should be between ${min} and ${max}.`);
  return whole ? Math.round(n) : Math.round(n * 100) / 100;
};
const emailOf = (v) => {
  const e = text(v, 'Email', 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail('That email address does not look right.');
  return e;
};
const list = (v, label, max) => {
  if (!Array.isArray(v)) return [];
  if (v.length > max) fail(`${label}: ${max} at most.`);
  return v;
};
const colorOf = (v) => (/^#[0-9a-f]{6}$/i.test(v ?? '') ? v.toLowerCase() : fail('Pick a brand colour.'));
const passwordOf = (v) => {
  if (typeof v !== 'string' || v.length < 8) fail('Use at least 8 characters for the password.');
  if (v.length > 200) fail('That password is too long.');
  return v;
};

const iso = (d) => d.toISOString().slice(0, 10);
export const addDays = (date, n) => { const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const mondayOf = (date) => addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));

const SESSION_DAYS = 60;

/**
 * @param store   data store (see store-sqlite.js)
 * @param crypto  { hash(pw), verify(pw, stored), token(), digest(token), password(), id() }
 */
export function createCore({ store, crypto, now = () => new Date() }) {
  const validDate = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && iso(new Date(v)) === v;
  // The phone knows its own local date; accept it when it is within a day of the server's.
  const todayOf = (b) => {
    const t = iso(now());
    return validDate(b.today) && b.today >= addDays(t, -1) && b.today <= addDays(t, 1) ? b.today : t;
  };
  const dateOf = (b) => {
    if (!b.date) return todayOf(b);
    if (!validDate(b.date)) fail('That date does not look right.');
    if (b.date > todayOf(b)) fail('You can only log up to today.');
    if (b.date < addDays(todayOf(b), -365)) fail('That date is too long ago.');
    return b.date;
  };

  const brandOf = (c) => c && { slug: c.slug, brand: c.brand, tagline: c.tagline, color: c.color, logo: c.logo };
  const publicUser = (u) => ({ id: u.id, role: u.role, name: u.name, email: u.email, mustChange: !!u.must_change });

  async function startSession(user) {
    const token = crypto.token();
    store.insert('sessions', { hash: await crypto.digest(token), user_id: user.id, expires: now().getTime() + SESSION_DAYS * 864e5 });
    return token;
  }
  async function userFor(token) {
    if (!token) return null;
    const s = store.get('sessions', { hash: await crypto.digest(token) });
    if (!s) return null;
    if (s.expires < now().getTime()) { store.remove('sessions', { id: s.id }); return null; }
    const u = store.get('users', { id: s.user_id });
    return allowed(u) ? u : null;
  }
  const allowed = (u) => !!u?.active && (u.role === 'owner' || !!store.get('coaches', { id: u.coach_id })?.active);
  const me = (u) => ({ user: publicUser(u), brand: u.coach_id ? brandOf(store.get('coaches', { id: u.coach_id })) : null });

  async function newLogin(fields) {
    if (store.get('users', { email: fields.email })) fail('That email address already has a login.', 409);
    const password = crypto.password();
    const pass = await crypto.hash(password);
    if (store.get('users', { email: fields.email })) fail('That email address already has a login.', 409);
    return { password, row: { ...fields, pass, must_change: 1, active: 1, created: now().toISOString() } };
  }
  async function resetLogin(u) {
    const password = crypto.password();
    store.update('users', u.id, { pass: await crypto.hash(password), must_change: 1 });
    store.remove('sessions', { user_id: u.id });
    return { name: u.name, email: u.email, password, slug: store.get('coaches', { id: u.coach_id }).slug };
  }
  const slugFor = (brand) => {
    const base = brand.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'coach';
    let s = base;
    for (let i = 2; store.get('coaches', { slug: s }); i++) s = `${base}-${i}`;
    return s;
  };

  const ownClient = (u, id) => store.get('users', { id: Number(id), role: 'client', coach_id: u.coach_id }) ?? fail('Client not found.', 404);
  const PLAN = { meal: ['meal_plans', 'meal_plan_id', 'meals'], workout: ['workout_plans', 'workout_plan_id', 'days'] };
  const kindOf = (k) => (Object.hasOwn(PLAN, k) ? PLAN[k] : fail('Unknown plan type.'));
  const ownPlan = (u, kind, id) => store.get(kindOf(kind)[0], { id: Number(id), coach_id: u.coach_id }) ?? fail('Plan not found.', 404);

  const cleanId = (v) => (/^[\w-]{1,40}$/.test(v ?? '') ? v : crypto.id());
  const cleanMeals = (v) => list(v, 'Meals', 12).map((m) => ({
    id: cleanId(m.id), name: text(m.name, 'Meal name', 60), time: text(m.time, 'Time', 20, false),
    items: list(m.items, 'Foods in a meal', 30).map((i) => ({
      food: text(i.food, 'Food', 120), amount: text(i.amount, 'Amount', 40, false),
      ...Object.fromEntries([['kcal', 'Calories', 5000], ['protein', 'Protein', 500], ['carbs', 'Carbs', 800], ['fat', 'Fat', 500]]
        .map(([k, l, max]) => [k, number(i[k], l, 0, max, { required: false }) ?? 0])),
    })),
  }));
  const cleanDays = (v) => list(v, 'Workouts', 14).map((d) => ({
    id: cleanId(d.id), name: text(d.name, 'Workout name', 60),
    weekdays: [...new Set(list(d.weekdays, 'Weekdays', 7).map((x) => number(x, 'Weekday', 0, 6, { whole: true })))].sort(), // 0 is Monday
    exercises: list(d.exercises, 'Exercises in a day', 30).map((x) => {
      const video = text(x.video, 'Video link', 400, false);
      if (video && !/^https:\/\//i.test(video)) fail('Video links need to start with https://');
      return {
        id: cleanId(x.id), name: text(x.name, 'Exercise name', 80), sets: number(x.sets, 'Sets', 1, 20, { whole: true }),
        reps: text(String(x.reps ?? ''), 'Reps', 20), rest: text(x.rest, 'Rest', 20, false), note: text(x.note, 'Note', 300, false), video,
      };
    }),
  }));

  // Everything recorded about one client, from the start of the week 12 weeks back.
  function clientRecord(c, today) {
    const from = addDays(mondayOf(today), -84);
    const recent = (t) => store.find(t, { client_id: c.id }).filter((r) => r.date >= from).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    return {
      steps: recent('step_logs'), cardio: recent('cardio_logs'), workouts: recent('workout_logs'), meals: recent('meal_logs'),
      weights: store.find('weight_logs', { client_id: c.id }).sort((a, b) => (a.week < b.week ? -1 : 1)),
      mealPlan: c.meal_plan_id ? store.get('meal_plans', { id: c.meal_plan_id }) : null,
      workoutPlan: c.workout_plan_id ? store.get('workout_plans', { id: c.workout_plan_id }) : null,
      goals: { steps: c.step_goal, cardio: c.cardio_goal, kg: c.target_kg },
    };
  }
  const summary = (c, today) => {
    const r = clientRecord(c, today), week = mondayOf(today), last7 = addDays(today, -6);
    const st = r.steps.filter((s) => s.date >= last7);
    const sum = (a, k) => a.reduce((n, x) => n + x[k], 0);
    const w = r.weights;
    return {
      id: c.id, name: c.name, email: c.email, active: !!c.active, signedIn: !c.must_change, lastSeen: c.last_seen,
      mealPlan: r.mealPlan?.name ?? null, workoutPlan: r.workoutPlan?.name ?? null, goals: r.goals,
      avgSteps: st.length ? Math.round(sum(st, 'steps') / st.length) : null,
      cardio: sum(r.cardio.filter((x) => x.date >= week), 'minutes'),
      workouts: r.workouts.filter((x) => x.date >= week).length,
      kg: w.at(-1)?.kg ?? null, change: w.length > 1 ? Math.round((w.at(-1).kg - w[0].kg) * 10) / 10 : null,
      weighedIn: w.at(-1)?.week === week,
    };
  };
  const goalsFrom = (b) => ({
    step_goal: number(b.stepGoal, 'Daily step goal', 0, 100000, { whole: true, required: false }),
    cardio_goal: number(b.cardioGoal, 'Weekly cardio goal', 0, 3000, { whole: true, required: false }),
    target_kg: number(b.targetKg, 'Target weight', 25, 400, { required: false }),
    notes: text(b.notes, 'Notes', 2000, false),
  });
  const upsert = (t, key, patch) => {
    const old = store.get(t, key);
    if (old) store.update(t, old.id, patch); else store.insert(t, { ...key, ...patch });
  };

  const open = {
    brand: (b) => { const c = store.get('coaches', { slug: String(b.slug ?? '') }); return { brand: c?.active ? brandOf(c) : null }; },
  };

  const any = {
    me: (b, u) => me(u),
    async changePassword(b, u) {
      if (!(await crypto.verify(String(b.current ?? ''), u.pass))) fail('Your current password is not right.');
      const next = passwordOf(b.next);
      if (next === b.current) fail('Choose a password that is different from the current one.');
      store.update('users', u.id, { pass: await crypto.hash(next), must_change: 0 });
      store.remove('sessions', { user_id: u.id });
      return { ...me({ ...u, must_change: 0 }), token: await startSession(u) };
    },
  };

  const owner = {
    coaches: () => ({
      coaches: store.find('coaches').map((c) => {
        const u = store.get('users', { coach_id: c.id, role: 'coach' });
        return { id: c.id, ...brandOf(c), active: !!c.active, name: u.name, email: u.email, signedIn: !u.must_change, lastSeen: u.last_seen, clients: store.find('users', { coach_id: c.id, role: 'client', active: 1 }).length };
      }),
    }),
    async addCoach(b) {
      const brand = text(b.brand, 'Business name', 60), color = colorOf(b.color), name = text(b.name, 'Coach name', 80);
      const { password, row } = await newLogin({ role: 'coach', name, email: emailOf(b.email) });
      const slug = slugFor(brand);
      store.transaction(() => {
        const id = store.insert('coaches', { slug, brand, tagline: '', color, logo: '', active: 1, created: now().toISOString() });
        store.insert('users', { ...row, coach_id: id });
      });
      return { name, email: row.email, password, slug };
    },
    resetCoach: (b) => resetLogin(store.get('users', { coach_id: Number(b.id), role: 'coach' }) ?? fail('Coach not found.', 404)),
    setCoachActive(b) {
      const c = store.get('coaches', { id: Number(b.id) }) ?? fail('Coach not found.', 404);
      store.update('coaches', c.id, { active: b.active ? 1 : 0 });
      if (!b.active) for (const u of store.find('users', { coach_id: c.id })) store.remove('sessions', { user_id: u.id });
      return {};
    },
  };

  const coach = {
    clients: (b, u) => ({ clients: store.find('users', { coach_id: u.coach_id, role: 'client' }).map((c) => summary(c, todayOf(b))) }),
    client(b, u) {
      const c = ownClient(u, b.id);
      return { client: { ...summary(c, todayOf(b)), notes: c.notes, mealPlanId: c.meal_plan_id, workoutPlanId: c.workout_plan_id }, record: clientRecord(c, todayOf(b)), plans: coach.plans(b, u) };
    },
    async addClient(b, u) {
      const name = text(b.name, 'Name', 80), goals = goalsFrom(b);
      const meal = b.mealPlanId ? ownPlan(u, 'meal', b.mealPlanId).id : null;
      const workout = b.workoutPlanId ? ownPlan(u, 'workout', b.workoutPlanId).id : null;
      const { password, row } = await newLogin({ role: 'client', coach_id: u.coach_id, name, email: emailOf(b.email), ...goals, meal_plan_id: meal, workout_plan_id: workout });
      const id = store.insert('users', row);
      return { id, name, email: row.email, password, slug: store.get('coaches', { id: u.coach_id }).slug };
    },
    saveClient(b, u) {
      const c = ownClient(u, b.id), email = emailOf(b.email), other = store.get('users', { email });
      if (other && other.id !== c.id) fail('That email address already has a login.', 409);
      store.update('users', c.id, { name: text(b.name, 'Name', 80), email, ...goalsFrom(b) });
      return {};
    },
    resetClient: (b, u) => resetLogin(ownClient(u, b.id)),
    setClientActive(b, u) {
      const c = ownClient(u, b.id);
      store.update('users', c.id, { active: b.active ? 1 : 0 });
      if (!b.active) store.remove('sessions', { user_id: c.id });
      return {};
    },
    deleteClient(b, u) {
      const c = ownClient(u, b.id);
      store.transaction(() => {
        for (const t of CLIENT_TABLES) store.remove(t, { client_id: c.id });
        store.remove('sessions', { user_id: c.id });
        store.remove('users', { id: c.id });
      });
      return {};
    },
    plans(b, u) {
      const clients = store.find('users', { coach_id: u.coach_id, role: 'client' });
      const withUse = (kind) => store.find(PLAN[kind][0], { coach_id: u.coach_id }).map((p) => ({ ...p, usedBy: clients.filter((c) => c[PLAN[kind][1]] === p.id).map((c) => c.name) }));
      return { meal: withUse('meal'), workout: withUse('workout') };
    },
    savePlan(b, u) {
      const [table, , field] = kindOf(b.kind);
      const row = { name: text(b.plan?.name, 'Plan name', 80), notes: text(b.plan?.notes, 'Notes', 2000, false), [field]: b.kind === 'meal' ? cleanMeals(b.plan.meals) : cleanDays(b.plan.days) };
      if (!row[field].length) fail(b.kind === 'meal' ? 'Add at least one meal.' : 'Add at least one workout day.');
      const used = b.kind === 'workout' ? row.days.flatMap((d) => d.weekdays) : [];
      if (new Set(used).size < used.length) fail('Each weekday can have one workout.');
      if (b.plan.id) { const id = ownPlan(u, b.kind, b.plan.id).id; store.update(table, id, row); return { id }; }
      return { id: store.insert(table, { ...row, coach_id: u.coach_id }) };
    },
    deletePlan(b, u) {
      const [table, ref] = kindOf(b.kind), p = ownPlan(u, b.kind, b.id);
      store.transaction(() => {
        for (const c of store.find('users', { coach_id: u.coach_id, [ref]: p.id })) store.update('users', c.id, { [ref]: null });
        store.remove(table, { id: p.id });
      });
      return {};
    },
    assign(b, u) {
      const c = ownClient(u, b.id), [, ref] = kindOf(b.kind);
      store.update('users', c.id, { [ref]: b.planId ? ownPlan(u, b.kind, b.planId).id : null });
      return {};
    },
    saveBrand(b, u) {
      const logo = b.logo ? String(b.logo) : '';
      if (logo && (logo.length > 300000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logo))) fail('That logo could not be used. Try a smaller image.');
      store.update('coaches', u.coach_id, { brand: text(b.brand, 'Business name', 60), tagline: text(b.tagline, 'Tagline', 80, false), color: colorOf(b.color), logo });
      return me(u);
    },
  };

  function workoutFor(b, u) {
    const plan = u.workout_plan_id && store.get('workout_plans', { id: u.workout_plan_id });
    const day = plan?.days.find((d) => d.id === b.dayId) ?? fail('That workout is no longer in your plan.', 404);
    const key = { client_id: u.id, date: dateOf(b), plan_id: plan.id, day_id: day.id };
    return { day, key, log: store.get('workout_logs', key) };
  }
  const LOGS = { steps: 'step_logs', cardio: 'cardio_logs', weights: 'weight_logs', workouts: 'workout_logs' };
  const client = {
    home: (b, u) => ({ record: clientRecord(u, todayOf(b)) }),
    logSteps(b, u) { upsert('step_logs', { client_id: u.id, date: dateOf(b) }, { steps: number(b.steps, 'Steps', 0, 150000, { whole: true }) }); return {}; },
    logCardio(b, u) {
      store.insert('cardio_logs', { client_id: u.id, date: dateOf(b), type: text(b.type, 'Activity', 40), minutes: number(b.minutes, 'Minutes', 1, 1440, { whole: true }), km: number(b.km, 'Distance', 0, 1000, { required: false }) });
      return {};
    },
    // One weigh-in per week: logging again in the same week replaces it.
    logWeight(b, u) { const date = dateOf(b); upsert('weight_logs', { client_id: u.id, week: mondayOf(date) }, { date, kg: number(b.kg, 'Weight', 25, 400) }); return {}; },
    toggleMeal(b, u) {
      const plan = u.meal_plan_id && store.get('meal_plans', { id: u.meal_plan_id });
      if (!plan || !plan.meals.some((m) => m.id === b.mealId)) fail('That meal is no longer in your plan.', 404);
      const key = { client_id: u.id, date: dateOf(b), plan_id: plan.id, meal_id: b.mealId };
      store.remove('meal_logs', key);
      if (b.done) store.insert('meal_logs', key);
      return {};
    },
    // Saves one exercise. All exercises done from the same workout on the same date share one entry.
    logExercise(b, u) {
      const { day, key, log } = workoutFor(b, u), x = day.exercises.find((e) => e.id === b.exerciseId) ?? fail('That exercise is no longer in your plan.', 404);
      const sets = list(b.sets, 'Sets', 20).map((s) => ({
        kg: number(s?.kg, 'Weight lifted', 0, 1000, { required: false }), reps: number(s?.reps, 'Reps', 0, 1000, { whole: true, required: false }), rest: number(s?.rest, 'Rest', 0, 3600, { whole: true, required: false }),
      }));
      while (sets.length && Object.values(sets.at(-1)).every((v) => v == null)) sets.pop();
      const order = day.exercises.map((e) => e.id), entries = (log?.entries ?? []).filter((e) => e.id !== x.id);
      if (sets.length) entries.push({ id: x.id, name: x.name, sets });
      entries.sort((p, q) => order.indexOf(p.id) - order.indexOf(q.id));
      if (!log) { if (entries.length) store.insert('workout_logs', { ...key, day_name: day.name, entries, notes: '' }); } else if (entries.length) store.update('workout_logs', log.id, { entries }); else store.remove('workout_logs', { id: log.id });
      return {};
    },
    workoutNote(b, u) {
      const { log } = workoutFor(b, u);
      if (!log) fail('Log an exercise first.');
      store.update('workout_logs', log.id, { notes: text(b.notes, 'Notes', 1000, false) });
      return {};
    },
    deleteLog(b, u) {
      if (!Object.hasOwn(LOGS, b.kind)) fail('Unknown entry.');
      store.remove(LOGS[b.kind], { id: Number(b.id), client_id: u.id });
      return {};
    },
  };

  const roles = { owner, coach, client };

  async function handle(op, body, token) {
    const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    if (op === 'login') {
      const u = store.get('users', { email: String(b.email ?? '').trim().toLowerCase() });
      const ok = await crypto.verify(String(b.password ?? ''), u?.pass ?? null);
      if (!ok || !allowed(u)) fail('That email and password do not match.', 401);
      store.update('users', u.id, { last_seen: now().toISOString() });
      return { ...me(u), token: await startSession(u) };
    }
    if (op === 'logout') { if (token) store.remove('sessions', { hash: await crypto.digest(token) }); return { token: null }; }
    if (Object.hasOwn(open, op)) return open[op](b);
    const u = (await userFor(token)) ?? fail('Please log in.', 401);
    if (Object.hasOwn(any, op)) return any[op](b, u);
    if (u.must_change) fail('Choose your own password first.', 403);
    const [role, name] = String(op).split('.');
    if (!Object.hasOwn(roles, role) || role !== u.role || !Object.hasOwn(roles[role], name ?? '')) fail('Not found.', 404);
    if (u.role === 'client' && u.last_seen?.slice(0, 10) !== iso(now())) store.update('users', u.id, { last_seen: now().toISOString() });
    return roles[role][name](b, u);
  }

  return { handle, startSession };
}
