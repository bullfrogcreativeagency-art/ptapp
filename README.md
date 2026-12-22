# White-label PT app

One app, many coaches. Each coach has their own name, logo, colour and login page (`/p/their-name`), and sees only their own clients.

| Who | Can do |
|---|---|
| Gym owner | Add coaches, reset their passwords, pause them. Does not see client health data. |
| Coach | Create clients (name and email). Keep a list of exercises. In each client's page: plan workouts one week at a time, with reps and weight for every set and the client's last weights alongside; keep a day as one of that client's saved workouts and reuse it; write a daily meal plan, which carries on until changed; set targets; see weekly weigh-ins and logs. Set branding. |
| Client | See assigned plans, start a workout, log sets and mark it complete, tick meals, log steps, cardio and one weigh-in a week. |

## Put it online with Cloudflare

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open **Workers & Pages**, then **Create application**, then **GitHub**, and pick the `ptapp` repo.
2. Name it `ptapp`, leave the build command empty, leave the deploy command as `npx wrangler deploy`, and choose **Save and Deploy**. The database is created for you.
3. Open the new Worker, then **Settings**, then **Variables and Secrets**, then **Add**. Add two of type **Secret**, then choose **Deploy**:
   - `OWNER_EMAIL`: the gym owner's email address
   - `OWNER_PASSWORD`: a temporary password, 8 characters or more
4. Open the Worker's `workers.dev` address and log in. You choose your own password straight away.
5. Optional: to use your own domain, go to **Settings**, then **Domains & Routes**, then **Add**, then **Custom Domain**. Do this before sending links to clients.

After that, every change on the `main` branch goes live by itself.

**Locked out as owner?** Change `OWNER_PASSWORD` to something new and deploy. That becomes your temporary password.

**The data** lives in one SQLite Durable Object called `PtApp`. Do not rename or remove it in `wrangler.jsonc`, and do not delete the Worker: that deletes the data. Cloudflare keeps 30 days of history that a developer can restore from.

**Cost:** the free plan covers 100,000 requests a day. If logging in ever shows Cloudflare error 1102, password checking has hit the free plan's processing limit, and Workers Paid (from $5 a month) fixes it.

## Run it on your computer

Needs Node 22.13 or newer.

    npm install
    npm run dev       # in Cloudflare's local runtime; put OWNER_EMAIL and OWNER_PASSWORD in a file called .dev.vars
    npm test
    npm run demo      # one-page demo with made-up people, in dist/

It also runs without Cloudflare: `OWNER_EMAIL=... OWNER_PASSWORD=... npm start`, or with the Dockerfile and a disk mounted at `/data`. Then `DATABASE_FILE`, `PORT` and `TRUST_PROXY=1` (behind one proxy) are the other settings. `npm run sample` makes a database of made-up people.

## Not in this version

- Steps are typed in. Reading them from Apple Health or Android Health Connect needs a native phone app.
- No emails are sent. Coaches copy the login message and send it themselves.
- Weights are in kg.

## Where things are

`src/core.js` holds every rule about who can see and change what. `src/schema.js` lists the data. `public/app.js` is the interface. `src/worker.js` runs it on Cloudflare and `server.js` on plain Node; both use `src/web.js`. The demo runs these same files in the browser.
