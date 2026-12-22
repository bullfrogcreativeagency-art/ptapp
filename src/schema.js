// One description of the data, used by the SQLite store and the in-browser demo store.
// Types: text, int, real, json. Adding a column here adds it to an existing database on next start.
export const schema = {
  coaches: {
    cols: { slug: 'text', brand: 'text', tagline: 'text', color: 'text', logo: 'text', active: 'int', created: 'text' },
    unique: [['slug']],
  },
  users: {
    cols: {
      role: 'text', coach_id: 'int', name: 'text', email: 'text', pass: 'text', must_change: 'int', active: 'int',
      created: 'text', last_seen: 'text', meal_plan_id: 'int', workout_plan_id: 'int',
      step_goal: 'int', cardio_goal: 'int', target_kg: 'real', notes: 'text',
    },
    unique: [['email']],
    index: [['coach_id']],
  },
  sessions: { cols: { hash: 'text', user_id: 'int', expires: 'int' }, unique: [['hash']], index: [['user_id']] },
  settings: { cols: { key: 'text', value: 'text' }, unique: [['key']] },
  login_tries: { cols: { key: 'text', n: 'int', until: 'int' }, unique: [['key']] },
  // Each client has their own plans. Rows with no client_id are older shared plans, kept so coaches can copy from them.
  meal_plans: { cols: { client_id: 'int', coach_id: 'int', name: 'text', notes: 'text', meals: 'json' }, index: [['coach_id']] },
  workout_plans: { cols: { client_id: 'int', coach_id: 'int', name: 'text', notes: 'text', days: 'json' }, index: [['coach_id']] },
  meal_logs: { cols: { client_id: 'int', date: 'text', plan_id: 'int', meal_id: 'text' }, unique: [['client_id', 'date', 'plan_id', 'meal_id']] },
  workout_logs: { cols: { client_id: 'int', date: 'text', plan_id: 'int', day_id: 'text', day_name: 'text', entries: 'json', notes: 'text' }, index: [['client_id', 'date']] },
  step_logs: { cols: { client_id: 'int', date: 'text', steps: 'int' }, unique: [['client_id', 'date']] },
  cardio_logs: { cols: { client_id: 'int', date: 'text', type: 'text', minutes: 'int', km: 'real' }, index: [['client_id', 'date']] },
  weight_logs: { cols: { client_id: 'int', week: 'text', date: 'text', kg: 'real' }, unique: [['client_id', 'week']] },
};

export const CLIENT_TABLES = ['meal_logs', 'workout_logs', 'step_logs', 'cardio_logs', 'weight_logs', 'meal_plans', 'workout_plans'];
