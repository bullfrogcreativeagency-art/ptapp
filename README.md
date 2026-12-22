# White-label PT app

One app, many coaches. Each coach has their own name, logo, colour and login page (`/p/their-name`), and sees only their own clients.

| Who | Can do |
|---|---|
| Gym owner | Add coaches, reset their passwords, pause them. Does not see client health data. |
| Coach | Create clients (name and email), write meal and workout plans, assign them, see logs, set branding. |
| Client | See assigned plans, tick meals, log sets, steps, cardio and one weigh-in a week. |

## Run it

Needs Node 22.13 or newer. There is nothing to install.

    OWNER_EMAIL=you@example.com OWNER_PASSWORD='choose-one' npm start    # http://localhost:3000
    npm test
    npm run sample && DATABASE_FILE=data/sample.db npm start             # with made-up people
    npm run demo                                                         # one-page demo in dist/

## Put it online

Any host that runs a Dockerfile with a persistent disk works. Mount the disk at `/data` and run one instance only.
Serve it over HTTPS: production logins use secure cookies.

| Setting | Meaning |
|---|---|
| `OWNER_EMAIL`, `OWNER_PASSWORD` | First start only: creates the gym owner's login. Leave the password out to have one printed in the log. |
| `DATABASE_FILE` | Where the data lives. Back this file up. |
| `TRUST_PROXY=1` | Set when the host puts one proxy in front, so login limits count real visitors. |
| `PORT` | Defaults to 3000. |

## Not in this version

- Steps are typed in. Reading them from Apple Health or Android Health Connect needs a native phone app.
- No emails are sent. Coaches copy the login message and send it themselves.
- Weights are in kg.

## Where things are

`src/core.js` holds every rule about who can see and change what. `src/schema.js` lists the data. `public/app.js` is the interface. The demo runs these same files in the browser.
