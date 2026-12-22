// Made-up people and plans, for trying the app out. Used by `npm run sample` and by the demo.
import { addDays, mondayOf, weekdayOf } from './core.js';

const food = (food, amount, kcal, protein, carbs, fat) => ({ food, amount, kcal, protein, carbs, fat });
// kg is one weight for every set, or a list with one for each.
const ex = (name, sets, reps, kg, rest, note = '', extras = {}) => ({ name, sets: Array.from({ length: sets }, (_, i) => ({ reps: [reps].flat()[i] ?? [reps].flat().at(-1), kg: [kg].flat()[i] ?? [kg].flat().at(-1) })), rest, note, ...extras });
const cardio = (name, far, dist, note) => ex(name, 0, '', null, '', note, { unit: 'cardio', far, dist, mins: null });

export function seed(store, { pass, today }) {
  const created = new Date().toISOString(), base = { pass, must_change: 0, active: 1, created, last_seen: created };
  const user = (o) => store.insert('users', { ...base, notes: '', ...o });
  const brand = (slug, name, tagline, color) => store.insert('coaches', { slug, brand: name, tagline, color, logo: '', active: 1, created });

  if (!store.get('users', { role: 'owner' })) user({ role: 'owner', name: 'Gym owner', email: 'owner@example.com' });
  const north = brand('northside-strength', 'Northside Strength', 'Stronger every week', '#d63a1e');
  const tide = brand('tide-coaching', 'Tide Coaching', 'Move well, feel well', '#0d6f78');
  user({ role: 'coach', coach_id: north, name: 'Maya Lund', email: 'maya@example.com' });
  user({ role: 'coach', coach_id: tide, name: 'Owen Pryce', email: 'owen@example.com' });

  const mealsA = [
    { id: 'breakfast', name: 'Breakfast', time: '7:30', items: [food('Porridge oats', '60 g', 225, 7, 36, 5), food('Semi-skimmed milk', '250 ml', 125, 9, 12, 4.5), food('Blueberries', '80 g', 46, 0.6, 12, 0.3), food('Whey protein', '1 scoop, 30 g', 120, 24, 2, 2)] },
    { id: 'lunch', name: 'Lunch', time: '12:30', items: [food('Chicken breast, cooked', '150 g', 248, 46, 0, 5.4), food('Basmati rice, cooked', '180 g', 234, 5, 51, 0.7), food('Mixed salad and olive oil', '1 bowl, 1 tbsp oil', 145, 1.5, 5, 14)] },
    { id: 'snack', name: 'Snack', time: '16:00', items: [food('Greek yoghurt, 0% fat', '170 g', 97, 17, 6, 0.6), food('Banana', '1 medium', 105, 1.3, 27, 0.4)] },
    { id: 'dinner', name: 'Dinner', time: '19:00', items: [food('Salmon fillet, baked', '130 g', 268, 29, 0, 16), food('New potatoes, boiled', '250 g', 188, 4.5, 41, 0.3), food('Tenderstem broccoli', '120 g', 42, 4, 5, 0.6)] },
  ];
  const mealsB = [
    { id: 'v1', name: 'Breakfast', time: '8:00', items: [food('Eggs, scrambled', '3', 230, 19, 2, 16), food('Wholemeal toast', '2 slices', 180, 8, 32, 2)] },
    { id: 'v2', name: 'Lunch', time: '13:00', items: [food('Lentil soup', '400 g', 240, 14, 36, 4), food('Feta', '50 g', 132, 7, 2, 11)] },
    { id: 'v3', name: 'Dinner', time: '19:00', items: [food('Tofu, firm', '200 g', 288, 34, 6, 17), food('Egg noodles, cooked', '200 g', 276, 9, 50, 4), food('Stir-fry veg', '200 g', 70, 5, 10, 1)] },
  ];
  // The sample week is built around today, so there is always a workout to open.
  const dow = weekdayOf(today), on = (n) => [(dow + n + 7) % 7];
  const strength = [
    { id: 'lower', name: 'Lower body', weekdays: on(-2), exercises: [ex('Back squat', 4, '6', 62.5, '2 min', 'Chest up, knees over toes'), ex('Romanian deadlift', 3, '8', 52.5, '90 sec'), ex('Walking lunge', 3, '10 each leg', null, '60 sec'), ex('Plank', 3, '45', null, '45 sec', '', { unit: 'timed' })] },
    { id: 'upper', name: 'Upper body', weekdays: on(0), exercises: [ex('Bench press', 4, '6', 37.5, '2 min', 'Shoulder blades pinned back'), ex('Cable fly', 3, '12', 12.5, '60 sec', 'Slow on the way back'), ex('Bent-over row', 4, '8', 35, '90 sec'), ex('Shoulder press', 3, '8', 22.5, '90 sec'), ex('Lat pulldown', 4, ['12', '10', '8', '8'], [35, 38, 42, 42], '60 sec', '', { variation: 'Wide grip' })] },
    { id: 'full', name: 'Full body', weekdays: on(2), exercises: [ex('Deadlift', 3, '5', 80, '2 min', 'Reset each rep'), ex('Incline dumbbell press', 3, '10', 14, '90 sec', '', { unit: 'each' }), ex('Split squat', 3, '8 each leg', null, '60 sec')] },
    { id: 'easy', name: 'Cardio and recovery', weekdays: on(1), exercises: [cardio('Bike', 8, 'km', 'Resistance 4, easy pace'), cardio('Rower', 1500, 'm', 'Steady'), ex('Full body stretch', 0, '', null, '', 'Hips, hamstrings and shoulders', { unit: 'mobility', mins: 15 })] },
  ].sort((a, b) => a.weekdays[0] - b.weekdays[0]);
  const flow = [0, 2, 4].map((w) => ({ id: 'flow' + w, name: 'Morning flow', weekdays: [w], exercises: [ex('Goblet squat', 3, '12', 16, '60 sec'), ex('Bird dog', 3, '8 each side', null, '30 sec')] }));
  const mealWeek = [0, 1, 2, 3, 4, 5, 6].flatMap((day) => ((day - dow) % 2 ? mealsB : mealsA).map((m) => ({ ...m, day })));
  const listOf = (coach_id, names) => Object.fromEntries([...new Set(names)].map((name) => [name, store.insert('exercises', { coach_id, name, video: '', active: 1 })]));
  const names = (days) => days.flatMap((d) => d.exercises.map((x) => x.name));
  const libs = { [north]: listOf(north, [...names(strength), 'Bicep curl', 'Tricep pushdown', 'Leg press', 'Face pull', 'Hip thrust']), [tide]: listOf(tide, names(flow)) };
  const link = (coach_id, days) => days.map((d) => ({ ...d, exercises: d.exercises.map((x) => ({ ...x, id: 'ex' + libs[coach_id][x.name], lib: libs[coach_id][x.name] })) }));
  const workoutPlan = (client_id, coach_id, week, name, days) => store.insert('workout_plans', { client_id, coach_id, week, name, notes: 'Leave two reps in the tank on every set. Add weight when all sets feel easy.', days: link(coach_id, days) });
  const mealPlan = (client_id, week, name) => store.insert('meal_plans', { client_id, coach_id: north, week, name, notes: 'Drink at least 2 litres of water a day. Swap any veg you like.', meals: mealWeek });

  const wk = mondayOf(today);
  const person = (coach_id, name, email, o, start, weekly, stepBase, weighedIn) => {
    const id = user({ role: 'client', coach_id, name, email, step_goal: 10000, cardio_goal: 120, ...o });
    for (let w = 9; w >= 0; w--) {
      if (!w && !weighedIn) continue;
      const week = addDays(wk, -7 * w);
      store.insert('weight_logs', { client_id: id, week, date: week, kg: Math.round((start + weekly * (9 - w) + [0, 0.3, -0.2, 0.1, -0.3][w % 5]) * 10) / 10 });
    }
    for (let d = 20; d >= 0; d--) if (d % 9 !== 7) store.insert('step_logs', { client_id: id, date: addDays(today, -d), steps: d ? stepBase + ((d * 1373 + id * 311) % 5200) : 6240 });
    for (let d = 52; d >= 1; d -= 3) store.insert('cardio_logs', { client_id: id, date: addDays(today, -d), type: ['Run', 'Cycle', 'Row'][d % 3 ? 0 : d % 2 + 1], minutes: 25 + ((d * 7) % 25), km: d % 3 ? 4 + (d % 4) : null });
    return id;
  };
  const sam = person(north, 'Jess Okafor', 'jess@example.com', { target_kg: 72, notes: 'Old left knee injury. Prefers morning sessions.' }, 79.6, -0.5, 6400, false);
  const before = workoutPlan(sam, north, addDays(wk, -21), 'Strength block 1', strength), upperLower = workoutPlan(sam, north, wk, 'Strength block 2', strength), lean = mealPlan(sam, wk, 'Lean and strong');
  const tom = person(north, 'Tom Hale', 'tom@example.com', { target_kg: 84 }, 78.4, 0.35, 7800, true);
  workoutPlan(tom, north, wk, 'Muscle gain week 1', strength); mealPlan(tom, wk, 'Building up');
  workoutPlan(person(north, 'Priya Nair', 'priya@example.com', {}, 66.2, -0.2, 8300, true), north, wk, 'First steps with weights', strength);
  workoutPlan(person(tide, 'Callum Reid', 'callum@example.com', { step_goal: 8000 }, 91.3, -0.4, 5200, true), tide, wk, 'Mobility and core', flow);

  const sets = (kg, reps, k) => Array.from({ length: k }, (_, i) => ({ kg, reps, rest: 90 + i * 10 }));
  [[9, 'lower', 'Lower body', [['Back squat', sets(60, 6, 4)], ['Romanian deadlift', sets(50, 8, 3)]]],
    [7, 'upper', 'Upper body', [['Bench press', sets(37.5, 6, 4)], ['Bent-over row', sets(35, 8, 4)]]],
    [5, 'full', 'Full body', [['Deadlift', sets(80, 5, 3)], ['Incline dumbbell press', sets(14, 10, 3)]]],
    [2, 'lower', 'Lower body', [['Back squat', sets(62.5, 6, 4)], ['Romanian deadlift', sets(52.5, 8, 3)]]],
  ].forEach(([d, day_id, day_name, e], i) => store.insert('workout_logs', { client_id: sam, date: addDays(today, -d), plan_id: addDays(today, -d) >= wk ? upperLower : before, day_id, day_name, entries: e.map(([name, s]) => ({ id: 'ex' + libs[north][name], name, sets: s })), notes: i === 3 ? 'Squats felt solid, knee was fine.' : '' }));
  const chest = [ex('Bench press', 4, ['10', '8', '6', '6'], [35, 37.5, 40, 40], '2 min'), ex('Incline dumbbell press', 3, '10', 14, '90 sec', '', { unit: 'each' }), ex('Cable fly', 3, '12', 12.5, '60 sec')];
  store.insert('saved_days', { client_id: sam, coach_id: north, name: 'Chest day', exercises: link(north, [{ exercises: chest }])[0].exercises });
  for (const m of ['breakfast', 'lunch']) store.insert('meal_logs', { client_id: sam, date: today, plan_id: lean, meal_id: m });
}
