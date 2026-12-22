import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileStore } from '../src/store-node.js';
import { ensureOwner } from '../src/web.js';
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
const workout = { name: 'Plan', notes: '', days: [{ id: 'a', name: 'Day A', weekdays: [0, 3], exercises: [{ id: 'sq', name: 'Squat', sets: 3, reps: '5' }] }] };
const meal = { name: 'Food', notes: '', meals: [{ id: 'm1', name: 'Breakfast', items: [{ food: 'Oats', kcal: 200 }] }] };

before(async () => {
  store = fileStore(':memory:');
  server = createApp({ store });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

let owner, coachA, coachB, client, clientId, plans = {};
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
test('coach creates a client with name and email, assigns plans, client sees them', async () => {
  plans.w = (await coachA('coach.savePlan', { kind: 'workout', plan: workout })).id;
  plans.m = (await coachA('coach.savePlan', { kind: 'meal', plan: meal })).id;
  const c = await coachA('coach.addClient', { name: 'Cat', email: 'Cat@Example.com', workoutPlanId: plans.w });
  clientId = c.id; client = await firstLogin(c);
  assert.equal((await client('client.home')).record.mealPlan, null);
  await coachA('coach.assign', { id: clientId, kind: 'meal', planId: plans.m });
  const { record } = await client('client.home');
  assert.equal(record.mealPlan.name, 'Food'); assert.equal(record.workoutPlan.days[0].exercises[0].name, 'Squat');
  assert.ok(!('notes' in record.goals));
  await coachA('coach.addClient', { name: 'Dup', email: 'cat@example.com' }, 409);
});
test('client logs steps, cardio, meals, a workout and one weight per week', async () => {
  await client('client.logSteps', { steps: 5000 }); await client('client.logSteps', { steps: 9000 });
  await client('client.logCardio', { type: 'Run', minutes: 30, km: 5 });
  await client('client.logWeight', { kg: 80 }); await client('client.logWeight', { kg: 79.5 });
  await client('client.toggleMeal', { mealId: 'm1', done: true }); await client('client.toggleMeal', { mealId: 'm1', done: true });
  const lift = (sets, more) => ['client.logExercise', { dayId: 'a', exerciseId: 'sq', sets, ...more }];
  await client('client.workoutNote', { dayId: 'a', notes: 'x' }, 400);
  await client(...lift([{ kg: 55 }]));
  await client(...lift([{ kg: 60, reps: 5, rest: 90 }, { kg: '62.5', reps: '', rest: '' }, { kg: '', reps: '', rest: '' }]));
  await client('client.workoutNote', { dayId: 'a', notes: 'Good' });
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
  assert.deepEqual(r.workoutPlan.days[0].weekdays, [0, 3]);
  const [s] = (await coachA('coach.clients')).clients;
  assert.equal(s.cardio, 30); assert.equal(s.weighedIn, true);
});
test('nobody can reach another coach\'s clients or plans', async () => {
  assert.equal((await coachB('coach.clients')).clients.length, 0);
  for (const op of ['client', 'saveClient', 'resetClient', 'deleteClient', 'setClientActive']) await coachB('coach.' + op, { id: clientId, name: 'X', email: 'x@example.com' }, 404);
  await coachB('coach.savePlan', { kind: 'meal', plan: { ...meal, id: plans.m } }, 404);
  await coachB('coach.deletePlan', { kind: 'meal', id: plans.m }, 404);
  await coachB('coach.addClient', { name: 'Eve', email: 'eve@example.com', mealPlanId: plans.m }, 404);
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
  const p = structuredClone(workout); p.days[0].exercises[0].video = 'javascript:alert(1)';
  await coachA('coach.savePlan', { kind: 'workout', plan: p }, 400);
  const clash = structuredClone(workout); clash.days.push({ ...clash.days[0], id: 'b' });
  await coachA('coach.savePlan', { kind: 'workout', plan: clash }, 400);
  await coachA('coach.saveBrand', { brand: 'A', color: '#112233', logo: 'data:image/svg+xml;base64,AAAA' }, 400);
  await coachA('coach.saveBrand', { brand: 'A', color: 'red;}' }, 400);
});
test('deleting a plan unassigns it; pausing and deleting a client ends access', async () => {
  await coachA('coach.deletePlan', { kind: 'meal', id: plans.m });
  assert.equal((await client('client.home')).record.mealPlan, null);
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
