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
const squat = { id: 'sq', name: 'Squat', sets: 3, reps: '5' }; // as first saved, before coaches had an exercise list
const breakfast = { id: 'm1', name: 'Breakfast', items: [{ food: 'Oats', kcal: 200 }] };
const wd = (new Date().getUTCDay() + 6) % 7, next = (wd + 1) % 7;
const addDays = (d, k) => new Date(Date.parse(d) + k * 864e5).toISOString().slice(0, 10), week = addDays(today, -wd);

before(async () => {
  store = fileStore(':memory:');
  server = createApp({ store });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

let owner, coachA, coachB, client, clientId, dayId, lift1;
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
  const { id: lib } = await coachA('coach.saveExercise', { name: 'Squat', video: 'https://example.com/squat' });
  await coachA('coach.saveExercise', { name: 'squat' }, 409);
  lift1 = { lib, sets: [{ reps: '5', kg: 60 }, { reps: '5', kg: '62.5' }, { reps: '3-5', kg: '' }], rest: '90 sec' };
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', week, weekdays: [wd, next], workout: { name: 'Legs', exercises: [lift1] } });
  await coachA('coach.saveDay', { id: clientId, kind: 'meal', week, weekdays: [wd, next], name: 'Lean', notes: 'Drink water', meals: [breakfast] });
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', week, weekdays: [next], workout: { exercises: [] } }); // rest day
  await coachA('coach.saveTargets', { id: clientId, stepGoal: 9000, cardioGoal: '', targetKg: 70 });
  await coachA('coach.saveClient', { id: clientId, name: 'Cat', email: 'cat@example.com', notes: 'Bad knee' });
  const { record } = await client('client.home');
  assert.deepEqual(record.workoutPlans[0].days.map((d) => [d.weekdays, d.name]), [[[wd], 'Legs']]);
  assert.deepEqual(record.mealPlans[0].meals.map((m) => m.day).sort(), [wd, next].sort());
  assert.equal(record.mealPlans[0].notes, 'Drink water');
  assert.deepEqual(record.goals, { steps: 9000, cardio: null, kg: 70 });
  const x = record.workoutPlans[0].days[0].exercises[0];
  assert.deepEqual([x.name, x.sets, x.video], ['Squat', [{ reps: '5', kg: 60 }, { reps: '5', kg: 62.5 }, { reps: '3-5', kg: null }], 'https://example.com/squat']);
  assert.equal(record.mealPlans[0].name, 'Lean');
  assert.ok(!JSON.stringify(record).includes('Bad knee'));
  dayId = record.workoutPlans[0].days[0].id;
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', week, weekdays: [wd], workout: { name: 'Legs', exercises: [lift1] } });
  assert.equal((await client('client.home')).record.workoutPlans[0].days[0].id, dayId); // editing a day keeps what was logged against it
  await coachA('coach.saveDay', { id: clientId, kind: 'workout', week, weekdays: [7], workout: { exercises: [lift1] } }, 400);
  await coachA('coach.addClient', { name: 'Dup', email: 'cat@example.com' }, 409);
});
test('copying a plan gives the other client their own copy', async () => {
  const o = await coachA('coach.addClient', { name: 'Fay', email: 'fay@example.com' });
  const { copyFrom } = await coachA('coach.client', { id: o.id });
  assert.deepEqual(copyFrom.workout.map((p) => p.client), ['Cat']);
  await coachA('coach.copyPlan', { id: o.id, kind: 'workout', week, from: copyFrom.workout[0].id });
  await coachA('coach.saveDay', { id: o.id, kind: 'workout', week, weekdays: [wd], workout: { name: 'Changed', exercises: [lift1] } });
  assert.equal((await client('client.home')).record.workoutPlans[0].days[0].name, 'Legs');
  assert.equal((await coachA('coach.client', { id: o.id })).record.workoutPlans[0].days[0].name, 'Changed');
  await coachB('coach.copyPlan', { id: clientId, kind: 'workout', week, from: copyFrom.workout[0].id }, 404);
  await coachA('coach.deleteClient', { id: o.id });
  assert.equal(store.find('workout_plans', { client_id: o.id }).length, 0);
});
test('client logs steps, cardio, meals, a workout and one weight per week', async () => {
  await client('client.logSteps', { steps: 5000 }); await client('client.logSteps', { steps: 9000 });
  await client('client.logCardio', { type: 'Run', minutes: 30, km: 5 });
  await client('client.logWeight', { kg: 80 }); await client('client.logWeight', { kg: 79.5 });
  await client('client.toggleMeal', { mealId: 'm1', done: true }); await client('client.toggleMeal', { mealId: 'm1', done: true });
  const lift = (sets, more) => ['client.logExercise', { dayId, exerciseId: 'ex1', sets, ...more }];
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
test('a workout is complete when marked so, or when every exercise is logged', async () => {
  const c = await coachA('coach.addClient', { name: 'Fin', email: 'fin@example.com' }), id = c.id, client = await firstLogin(c);
  const { id: lib } = await coachA('coach.saveExercise', { name: 'Lunge' });
  await coachA('coach.saveDay', { id, kind: 'workout', week, weekdays: [wd], workout: { name: 'Legs', exercises: [lift1, { ...lift1, lib }] } });
  const date = today, log = async () => (await client('client.home')).record.workouts.find((w) => w.date === date), count = async () => (await coachA('coach.clients')).clients.find((c) => c.id === id).workouts;
  const { record } = await client('client.home'), day = record.workoutPlans.at(-1).days[0], [a, b] = day.exercises;
  assert.equal(day.exercises.length, 2);
  const does = (x, sets, done) => client('client.logExercise', { date, dayId: day.id, exerciseId: x.id, sets, done });
  assert.equal((await does(a, [], true)).complete, false); // complete without weights
  assert.deepEqual([(await log()).done, (await log()).entries[0].sets, await count()], [0, [], 0]);
  await client('client.finishWorkout', { date, dayId: day.id, done: true });
  assert.deepEqual([(await log()).done, await count()], [1, 1]);
  await client('client.finishWorkout', { date, dayId: day.id, done: false });
  assert.equal((await log()).done, 0);
  assert.equal((await does(b, [{ kg: 50 }], true)).complete, true);
  assert.equal((await log()).done, 1);
  await does(b, []); assert.equal((await log()).done, 0); // taking one off reopens it
  await does(a, []); assert.equal(await log(), undefined);
  await client('client.finishWorkout', { date: '2999-01-01', dayId: day.id, done: true }, 400);
  await coachA('coach.deleteClient', { id });
});

test('optional extras: target types, variations and cardio days', async () => {
  const c = await coachA('coach.addClient', { name: 'Ext', email: 'ext@example.com' }), id = c.id, client = await firstLogin(c), { lib } = lift1;
  const save = (exercises, want) => coachA('coach.saveDay', { id, kind: 'workout', week, weekdays: [wd], workout: { name: 'Mixed', exercises } }, want);
  await save([{ ...lift1, unit: 'stones' }], 400);
  await save([{ ...lift1, sets: Array(21).fill({ reps: '5' }) }], 400); await save([{ ...lift1, sets: [] }], 400); await save([{ ...lift1, sets: [{ kg: 5 }] }], 400);
  await save([lift1, { ...lift1, unit: 'side', variation: ' Narrow grip ' }, { lib, unit: 'timed', sets: [{ reps: '45', kg: 5 }] }, { lib, unit: 'cardio', far: 1500, dist: 'm' }, { lib, unit: 'mobility', mins: 20 }]);
  const plan = async () => (await client('client.home')).record.workoutPlans.at(-1).days[0], day = await plan(), [plain, side, timed, row, stretch] = day.exercises;
  assert.deepEqual(Object.keys(plain).sort(), ['id', 'lib', 'name', 'note', 'rest', 'sets', 'video']); // plain exercises carry no extras
  assert.deepEqual([side.unit, side.variation], ['side', 'Narrow grip']);
  assert.equal(timed.sets[0].kg, null); assert.deepEqual([row.far, row.dist, row.mins, stretch.mins], [1500, 'm', null, 20]);
  const does = (x, sets, want) => client('client.logExercise', { dayId: day.id, exerciseId: x.id, sets, done: true }, want);
  await does(side, [{ kg: 10, reps: 5 }]); await does(timed, [{ kg: 9, reps: 1200 }]); await does(row, [{ far: 1500, mins: 8 }]); await does(stretch, [{ mins: 20 }]);
  await does(plain, [{ reps: 1200 }], 400);
  const { record: r } = await client('client.home'), e = r.workouts[0].entries;
  assert.deepEqual(e[0], { id: side.id, name: 'Squat', sets: [{ kg: 10, reps: 5, rest: null }], unit: 'side', variation: 'Narrow grip' });
  assert.equal(e[1].sets[0].kg, null); assert.deepEqual(e[2], { id: row.id, name: 'Squat', sets: [{ far: 1500, mins: 8 }], unit: 'cardio', dist: 'm' });
  assert.deepEqual(r.cardio.map((x) => [x.minutes, x.km]), [[8, 1.5]]); // cardio counts towards the week, stretching does not
  await coachA('coach.deleteClient', { id });
});
test('workouts are planned one week at a time, and meals carry on', async () => {
  const c = await coachA('coach.addClient', { name: 'Wes', email: 'wes@example.com' }), id = c.id, client = await firstLogin(c), later = addDays(week, 7);
  const save = (w, name, want) => coachA('coach.saveDay', { id, kind: 'workout', week: w, weekdays: [wd], name, workout: { name: 'Push day A', exercises: [lift1] } }, want);
  const record = async () => (await client('client.home')).record, plans = async () => (await record()).workoutPlans.map((p) => [p.week, p.name, p.days.length]);
  await save(week, 'Week 1'); assert.deepEqual(await plans(), [[week, 'Week 1', 1]]);
  await coachA('coach.saveDay', { id, kind: 'workout', week: later, weekdays: [next], name: 'Week 2', workout: { name: 'Pull', exercises: [lift1] } });
  assert.deepEqual(await plans(), [[week, 'Week 1', 1], [later, 'Week 2', 1]]); // nothing carried over
  await save(addDays(week, -7), 'Rewrite', 400); await save(addDays(week, 1), 'Not a Monday', 400);
  // A meal plan repeating from the start: changing this week moves this week's ticks across and leaves the older plan alone.
  await coachA('coach.saveDay', { id, kind: 'meal', week, weekdays: [wd], name: 'Lean', meals: [breakfast] });
  await client('client.toggleMeal', { mealId: 'm1', done: true });
  const [p] = store.find('meal_plans', { client_id: id }); store.update('meal_plans', p.id, { week: '' });
  await coachA('coach.saveDay', { id, kind: 'meal', week, weekdays: [wd], name: 'Leaner', meals: [breakfast] });
  const r = await record(); assert.deepEqual(r.mealPlans.map((m) => [m.week, m.name]), [['', 'Lean'], [week, 'Leaner']]); assert.equal(r.meals[0].plan_id, r.mealPlans[1].id);
  await coachA('coach.deleteClient', { id });
});
test('a day can be kept for one client and reused, and the coach sees what they lifted', async () => {
  const c = await coachA('coach.addClient', { name: 'Kim', email: 'kim@example.com' }), id = c.id, client = await firstLogin(c), open = () => coachA('coach.client', { id });
  const save = (more, want) => coachA('coach.saveDay', { id, kind: 'workout', week, weekdays: [wd], keep: true, workout: { name: 'Chest day', exercises: [lift1] }, ...more }, want);
  await save({ workout: { exercises: [lift1] } }, 400); // needs a name
  await save(); await save({ workout: { name: 'chest day', exercises: [lift1, lift1] } }); await save({ keep: false, workout: { name: 'Other', exercises: [lift1] } });
  const { saved } = await open(); assert.deepEqual(saved.map((d) => [d.name, d.exercises.length, d.exercises[0].name]), [['chest day', 2, 'Squat']]);
  assert.equal((await coachA('coach.client', { id: clientId })).saved.length, 0); // only for this client
  const dayId = (await client('client.home')).record.workoutPlans[0].days[0].id, x = `ex${lift1.lib}`;
  await client('client.logExercise', { dayId, exerciseId: x, sets: [{ kg: 100, reps: 3 }] });
  store.insert('workout_logs', { client_id: id, date: addDays(today, -200), plan_id: 0, day_id: 'z', day_name: 'Old', entries: [{ id: x, name: 'Squat', sets: [{ kg: 80, reps: 5, rest: null }] }], notes: '' });
  assert.deepEqual((await coachA('coach.history', { id, lib: lift1.lib })).times.map((t) => [t.date, t.entry.sets[0].kg]), [[today, 100], [addDays(today, -200), 80]]);
  assert.deepEqual((await open()).longAgo.map((l) => l.entries[0].sets[0].kg), [80]);
  await coachB('coach.history', { id, lib: lift1.lib }, 404); await coachB('coach.removeSavedDay', { id, saved: saved[0].id }, 404);
  await coachA('coach.removeSavedDay', { id: clientId, saved: saved[0].id }); assert.equal((await open()).saved.length, 1);
  await coachA('coach.removeSavedDay', { id, saved: saved[0].id }); assert.equal((await open()).saved.length, 0);
  await save(); await coachA('coach.deleteClient', { id }); assert.equal(store.find('saved_days').length, 0);
});
test('weeks that were repeating keep what the client could see', () => {
  const old = fileStore(':memory:'), crypto = { id: () => 'n' + Math.random() }, back = addDays(week, -14), start = () => createCore({ store: old, crypto });
  const c = old.insert('users', { role: 'client', coach_id: 1, name: 'x', email: 'x' });
  const day = { id: 'a', name: 'A', weekdays: [0], exercises: [{ id: 'ex1', lib: 1, name: 'Squat', sets: 2, reps: '8', kg: 50, rest: '', note: '', more: [{ sets: 1, reps: '5', kg: 60 }] }, { id: 'ex2', lib: 2, name: 'Row', unit: 'cardio', sets: 1, reps: '', kg: null, far: 5, dist: 'km', mins: null }] };
  const plan = old.insert('workout_plans', { client_id: c, coach_id: 1, week: back, name: 'Block', notes: '', days: [day] });
  const [l1, l2] = [back, week].map((date) => old.insert('workout_logs', { client_id: c, date, plan_id: plan, day_id: 'a', day_name: 'A', entries: [], notes: '' }));
  start(); const n = old.find('workout_plans'); start(); assert.equal(old.find('workout_plans').length, n.length);
  assert.deepEqual(n.map((p) => p.week), [back, addDays(back, 7), week]); // up to this week, and not beyond it
  assert.deepEqual(n[2].days[0].exercises[0].sets, [{ reps: '8', kg: 50 }, { reps: '8', kg: 50 }, { reps: '5', kg: 60 }]); assert.deepEqual(n[2].days[0].exercises[1].sets, []);
  assert.deepEqual([l1, l2].map((id) => old.get('workout_logs', { id }).plan_id), [plan, n[2].id]);
});
test('exercises can be renamed and removed without breaking plans', async () => {
  await coachA('coach.saveExercise', { id: lift1.lib, name: 'Back squat' });
  await coachA('coach.removeExercise', { id: lift1.lib });
  assert.equal((await client('client.home')).record.workoutPlans.at(-1).days[0].exercises[0].name, 'Back squat');
  await coachB('coach.saveExercise', { id: lift1.lib, name: 'Mine' }, 404); await coachB('coach.removeExercise', { id: lift1.lib }, 404);
  assert.equal((await coachB('coach.exercises')).exercises.length, 0);
  const bob = await coachB('coach.addClient', { name: 'Gil', email: 'gil@example.com' });
  await coachB('coach.saveDay', { id: bob.id, kind: 'workout', week, weekdays: [0], workout: { exercises: [lift1] } }, 400);
  await coachB('coach.deleteClient', { id: bob.id });
  assert.equal((await coachA('coach.saveExercise', { name: 'back squat' })).id, lift1.lib); // adding it again brings the same one back
});
test('nobody can reach another coach\'s clients or plans', async () => {
  assert.equal((await coachB('coach.clients')).clients.length, 0);
  for (const op of ['client', 'saveClient', 'resetClient', 'deleteClient', 'setClientActive', 'saveTargets', 'saveDay', 'copyPlan']) await coachB('coach.' + op, { id: clientId, name: 'X', email: 'x@example.com', kind: 'meal', week, weekdays: [0], meals: [], from: 1 }, 404);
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
  await coachA('coach.saveExercise', { name: 'Bad', video: 'javascript:alert(1)' }, 400);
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
  old.insert('workout_logs', { client_id: c1, date: today, plan_id: w, day_id: 'a', day_name: 'A', entries: [{ id: 'sq', name: 'Squat', sets: [{ kg: 50 }] }], notes: '' });
  old.insert('meal_logs', { client_id: c1, date: today, plan_id: m, meal_id: 'm1' });
  createCore({ store: old, crypto }); createCore({ store: old, crypto }); // the second start changes nothing
  const [u1, u2] = [c1, c2].map((id) => old.get('users', { id }));
  assert.notEqual(u1.workout_plan_id, u2.workout_plan_id);
  const p = old.get('workout_plans', { id: u1.workout_plan_id });
  assert.equal(p.client_id, c1); assert.deepEqual(p.days.map((d) => [d.name, d.weekdays[0]]), [['A', 0], ['B', 1], ['A', 3]]); assert.equal(p.days[0].id, 'a');
  assert.equal(old.get('meal_plans', { id: u1.meal_plan_id }).meals.length, 7);
  const now = old.get('workout_plans', { client_id: c1, week }); assert.deepEqual(now.days, p.days); assert.equal(old.get('workout_logs', { client_id: c1 }).plan_id, now.id); assert.equal(old.get('meal_logs', { client_id: c1 }).plan_id, u1.meal_plan_id);
  const lib = old.find('exercises'); assert.deepEqual(lib.map((e) => [e.coach_id, e.name]), [[1, 'Squat']]);
  assert.ok(p.days.every((d) => d.exercises[0].id === `ex${lib[0].id}` && d.exercises[0].lib === lib[0].id));
  assert.equal(old.get('workout_logs', { client_id: c1 }).entries[0].id, `ex${lib[0].id}`);
  assert.equal(old.find('workout_plans').length, 5); // the shared plan is still there to copy from
});
