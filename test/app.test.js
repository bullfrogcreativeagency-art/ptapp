import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileStore } from '../src/store-node.js';
import { ensureOwner } from '../src/web.js';
import { createCore } from '../src/core.js';
import { createApp } from '../server.js';

const today = new Date().toISOString().slice(0, 10);
let base, server, store;
function browser() {
  let cookie = '';
  return async (op, body = {}, want = 200) => {
    const r = await fetch(`${base}/api/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const data = await r.json();
    assert.equal(r.status, want, `${op}: ${JSON.stringify(data)}`);
    return data;
  };
}
async function firstLogin(c) {
  const b = browser();
  assert.equal((await b('login', c)).user.mustChange, true);
  await b('client.home', {}, 403); // nothing opens until they pick a password
  await b('changePassword', { current: c.password, next: 'my-own-password' });
  return b;
}
const squat = { id: 'sq', name: 'Squat', sets: 3, reps: '5' };
const breakfast = { id: 'm1', name: 'Breakfast', items: [{ food: 'Oats', kcal: 200 }] };
const wd = (new Date().getUTCDay() + 6) % 7, next = (wd + 1) % 7;

before(async () => {
  store = fileStore(':memory:');
  server = createApp({ store });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

let owner, coachA, coachB, client, clientId, dayId;
test('owner adds coaches, who get their own logins and brands', async () => {
  const setup = { email: 'Owner@example.com', password: 'owner-password' };
  await browser()('login', setup, 503); // nobody can get in, or claim the app, before it is set up
  assert.equal(await ensureOwner(store, { ...setup, password: 'short' }), false);
  await ensureOwner(store, setup);
  owner = await firstLogin(setup);
  await ensureOwner(store, setup); // a restart with the same settings changes nothing
  await owner('owner.coaches');
  const a = await owner('owner.addCoach', { brand: 'Alpha Fit', name: 'Ann', email: 'ann@example.com', color: '#112233' });
  const b = await owner('owner.addCoach', { brand: 'Alpha Fit', name: 'Bob', email: 'bob@example.com', color: '#445566' });
  assert.notEqual(a.slug, b.slug);
  coachA = await firstLogin(a); coachB = await firstLogin(b);
  assert.equal((await browser()('brand', { slug: a.slug })).brand.color, '#112233');
});
test('coach creates a client with name and email, then writes a plan for them day by day', async () => {
  const c = await coachA('coach.addClient', { name: 'Cat', email: 'Cat@Example.com', notes: 'Bad knee' });
  clientId = c.id; client = await firstLogin(c);
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', weekdays: [wd, next], workout: { name: 'Legs', exercises: [squat] } });
  await coachA('coach.saveDay', { id: clientId, kind: 'meal', weekdays: [wd, next], meals: [breakfast] });
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', weekdays: [next], workout: { exercises: [] } }); // rest day
  await coachA('coach.savePlanNotes', { id: clientId, kind: 'meal', notes: 'Drink water' });
  await coachA('coach.saveTargets', { id: clientId, stepGoal: 9000, cardioGoal: '', targetKg: 70 });
  await coachA('coach.saveClient', { id: clientId, name: 'Cat', email: 'cat@example.com', notes: 'Bad knee' });
  const { record } = await client('client.home');
  assert.deepEqual(record.workoutPlan.days.map((d) => [d.weekdays, d.name]), [[[wd], 'Legs']]);
  assert.deepEqual(record.mealPlan.meals.map((m) => m.day).sort(), [wd, next].sort());
  assert.equal(record.mealPlan.notes, 'Drink water');
  assert.deepEqual(record.goals, { steps: 9000, cardio: null, kg: 70 });
  assert.ok(!JSON.stringify(record).includes('Bad knee'));
  dayId = record.workoutPlan.days[0].id;
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', weekdays: [wd], workout: { name: 'Legs', exercises: [squat] } });
  assert.equal((await client('client.home')).record.workoutPlan.days[0].id, dayId); // editing a day keeps what was logged against it
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', weekdays: [7], workout: { exercises: [squat] } }, 400);
  await coachA('coach.addClient', { name: 'Dup', email: 'cat@example.com' }, 409);
});
test('copying a plan gives the other client their own copy', async () => {
  const o = await coachA('coach.addClient', { name: 'Fay', email: 'fay@example.com' });
  const { copyFrom } = await coachA('coach.client', { id: o.id });
  assert.deepEqual(copyFrom.workout.map((p) => p.name), ['Cat']);
  await coachA('coach.copyPlan', { id: o.id, kind: 'workout', from: copyFrom.workout[0].id });
  await coachA('coach.saveDay', { id: o.id, kind: 'workout', weekdays: [wd], workout: { name: 'Changed', exercises: [squat] } });
  assert.equal((await client('client.home')).record.workoutPlan.days[0].name, 'Legs');
  assert.equal((await coachA('coach.client', { id: o.id })).record.workoutPlan.days[0].name, 'Changed');
  await coachB('coach.copyPlan', { id: clientId, kind: 'workout', from: copyFrom.workout[0].id }, 404);
  await coachA('coach.deleteClient', { id: o.id });
  assert.equal(store.find('workout_plans', { client_id: o.id }).length, 0);
});
test('client logs steps, cardio, meals, a workout and one weight per week', async () => {
  await client('client.logSteps', { steps: 5000 }); await client('client.logSteps', { steps: 9000 });
  await client('client.logCardio', { type: 'Run', minutes: 30, km: 5 });
  await client('client.logWeight', { kg: 80 }); await client('client.logWeight', { kg: 79.5 });
  await client('client.toggleMeal', { mealId: 'm1', done: true }); await client('client.toggleMeal', { mealId: 'm1', done: true });
  const lift = (sets, more) => ['client.logExercise', { dayId, exerciseId: 'sq', sets, ...more }];
  await client('client.workoutNote', { dayId, notes: 'x' }, 400);
  await client(...lift([{ kg: 55 }]));
  await client(...lift([{ kg: 60, reps: 5, rest: 90 }, { kg: '62.5', reps: '', rest: '' }, { kg: '', reps: '', rest: '' }]));
  await client('client.workoutNote', { dayId, notes: 'Good' });
  await client(...lift([{ kg: 1 }], { exerciseId: 'nope' }), 404);
  await client(...lift([{ kg: 1 }], { date: '2999-01-01' }), 400);
  await client(...lift([{ rest: -1 }]), 400);
  await client('client.logSteps', { steps: 1, date: '2999-01-01' }, 400);
  await client('client.logSteps', { steps: -5 }, 400);
  const { record: r } = await coachA('coach.client', { id: clientId });
  assert.deepEqual(r.steps.map((s) => [s.date, s.steps]), [[today, 9000]]);
  assert.deepEqual(r.weights.map((w) => w.kg), [79.5]);
  assert.equal(r.meals.length, 1); assert.equal(r.workouts.length, 1); assert.equal(r.workouts[0].notes, 'Good');
  assert.deepEqual(r.workouts[0].entries[0].sets, [{ kg: 60, reps: 5, rest: 90 }, { kg: 62.5, reps: null, rest: null }]);
  await client('client.toggleMeal', { mealId: 'm1', done: true, date: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10) }, 404); // no meals that weekday
  const [s] = (await coachA('coach.clients')).clients;
  assert.equal(s.cardio, 30); assert.equal(s.weighedIn, true);
});
test('nobody can reach another coach\'s clients or plans', async () => {
  assert.equal((await coachB('coach.clients')).clients.length, 0);
  for (const op of ['client', 'saveClient', 'resetClient', 'deleteClient', 'setClientActive', 'saveTargets', 'savePlanNotes', 'saveDay', 'copyPlan']) await coachB('coach.' + op, { id: clientId, name: 'X', email: 'x@example.com', kind: 'meal', weekdays: [0], meals: [], from: 1 }, 404);
  await client('coach.clients', {}, 404); await client('owner.coaches', {}, 404); await coachA('owner.coaches', {}, 404); await owner('coach.clients', {}, 404);
  await browser()('client.home', {}, 401);
  for (const op of ['constructor', 'client.constructor', '__proto__.x', 'client.__proto__']) await client(op, {}, 404);
});
test('one client cannot delete another client\'s entries', async () => {
  const other = await firstLogin(await coachA('coach.addClient', { name: 'Dan', email: 'dan@example.com' }));
  const id = (await client('client.home')).record.steps[0].id;
  await other('client.deleteLog', { kind: 'steps', id });
  assert.equal((await client('client.home')).record.steps.length, 1);
  await client('client.deleteLog', { kind: 'steps', id });
  assert.equal((await client('client.home')).record.steps.length, 0);
});
test('bad links and logos are refused', async () => {
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', weekdays: [0], workout: { exercises: [{ ...squat, video: 'javascript:alert(1)' }] } }, 400);
  await coachA('coach.saveBrand', { brand: 'A', color: '#112233', logo: 'data:image/svg+xml;base64,AAAA' }, 400);
  await coachA('coach.saveBrand', { brand: 'A', color: 'red;}' }, 400);
});
test('pausing and deleting a client ends access', async () => {
  await coachA('coach.setClientActive', { id: clientId, active: false });
  await client('client.home', {}, 401);
  await browser()('login', { email: 'cat@example.com', password: 'my-own-password' }, 401);
  await coachA('coach.deleteClient', { id: clientId });
  assert.equal(store.find('weight_logs', { client_id: clientId }).length, 0);
});
test('pausing a coach locks out the coach and their clients', async () => {
  const dan = browser(); await dan('login', { email: 'dan@example.com', password: 'my-own-password' });
  const a = (await owner('owner.coaches')).coaches.find((c) => c.email === 'ann@example.com');
  await owner('owner.setCoachActive', { id: a.id, active: false });
  await dan('client.home', {}, 401); await coachA('coach.clients', {}, 401); await coachB('coach.clients');
});
test('repeated wrong passwords are blocked, and passwords are not stored in the clear', async () => {
  const b = browser();
  for (let i = 0; i < 10; i++) await b('login', { email: 'bob@example.com', password: 'wrong' }, 401);
  await b('login', { email: 'bob@example.com', password: 'my-own-password' }, 429);
  assert.ok(!JSON.stringify(store.find('users')).includes('my-own-password'));
});
test('changing the owner password setting lets a locked-out owner back in', async () => {
  await ensureOwner(store, { email: 'owner@example.com', password: 'a-new-password' });
  await owner('owner.coaches', {}, 401);
  owner = await firstLogin({ email: 'owner@example.com', password: 'a-new-password' });
  assert.equal(store.find('users', { role: 'owner' }).length, 1);
});
test('pages, manifest and icon load', async () => {
  const get = (p) => fetch(base + p);
  for (const p of ['/', '/p/alpha-fit-2', '/app.js', '/styles.css', '/p/alpha-fit-2/icon', '/health']) assert.equal((await get(p)).status, 200, p);
  assert.equal((await (await get('/p/alpha-fit-2/manifest.webmanifest')).json()).name, 'Alpha Fit');
  assert.equal((await get('/server.js')).status, 404);
  assert.equal((await fetch(base + '/api/login', { method: 'POST', body: 'x' })).status, 415);
});

test('data from the first version is carried over', () => {
  const old = fileStore(':memory:'), crypto = { id: () => 'new' + Math.random() };
  const w = old.insert('workout_plans', { coach_id: 1, name: 'Shared', notes: 'n', days: [{ id: 'a', name: 'A', weekdays: [0, 3], exercises: [squat] }, { id: 'b', name: 'B', exercises: [squat] }] });
  const m = old.insert('meal_plans', { coach_id: 1, name: 'Food', notes: '', meals: [breakfast] });
  const [c1, c2] = ['x', 'y'].map((e) => old.insert('users', { role: 'client', coach_id: 1, name: e, email: e, workout_plan_id: w, meal_plan_id: m }));
  old.insert('workout_logs', { client_id: c1, date: today, plan_id: w, day_id: 'a', day_name: 'A', entries: [], notes: '' });
  old.insert('meal_logs', { client_id: c1, date: today, plan_id: m, meal_id: 'm1' });
  createCore({ store: old, crypto }); createCore({ store: old, crypto }); // the second start changes nothing
  const [u1, u2] = [c1, c2].map((id) => old.get('users', { id }));
  assert.notEqual(u1.workout_plan_id, u2.workout_plan_id);
  const p = old.get('workout_plans', { id: u1.workout_plan_id });
  assert.equal(p.client_id, c1); assert.deepEqual(p.days.map((d) => [d.name, d.weekdays[0]]), [['A', 0], ['B', 1], ['A', 3]]); assert.equal(p.days[0].id, 'a');
  assert.equal(old.get('meal_plans', { id: u1.meal_plan_id }).meals.length, 7);
  assert.equal(old.get('workout_logs', { client_id: c1 }).plan_id, u1.workout_plan_id); assert.equal(old.get('meal_logs', { client_id: c1 }).plan_id, u1.meal_plan_id);
  assert.equal(old.find('workout_plans').length, 3); // the shared plan is still there to copy from
});
