# Kingdom 3507 Event Council

Open `index.html` for an offline front-end preview. To collect submissions and use the admin panel, run the server with Node.js 24 or newer. There are no package dependencies.

## Event forms

- **The Karuak Ceremony** accepts any time of day in UTC, down to the minute. The form shows the equivalent in the device’s time zone using today’s UTC date.
- **Ark of Osiris** is scheduled for Sunday at 20:00 UTC. The RSVP asks for an in-game name and a yes or no response.
- **Mightiest Governor Event** asks for an in-game name, the desired commander, and current levels for all four skills. Use 0 for a locked skill or a commander you haven’t unlocked.

My Responses lets a player edit or clear the entry for each event. When the server is running, a browser cookie identifies the player’s browser and the server stores the latest entry for each event. Earlier offline drafts are separate from submissions made through the server. Clearing cookies or using another browser creates a new browser identity.

## Run locally

1. Copy `.env.example` to `.env` and set `KINGDOM_ADMIN_PASSWORD` in the copy.
2. From the project folder, run `node --env-file=.env server.mjs`.
3. Open `http://127.0.0.1:8048/` for the event forms. The **Admin panel** link at the bottom opens `/admin`, where leadership can sign in and review Karuak vote totals, Ark RSVPs, and MGE requests.

With Supabase values empty, the server uses a local SQLite database in `.data`. The SQLite file and admin password stay outside the files the web server serves.

## Connect Supabase

1. The migration `supabase/migrations/20261209025154_kingdom_responses.sql` is already applied to the Kingdom 3507 Supabase project at `https://zwfunqfjhwvytuftahrk.supabase.co`. Apply it only if you set up a different project. The migration enables row-level security and restricts direct table access to the server role.
2. Set `SUPABASE_URL=https://zwfunqfjhwvytuftahrk.supabase.co` and set `SUPABASE_SECRET_KEY` in the server environment on a host that can reach Supabase. Use a Supabase secret key, which starts with `sb_secret_`, or the project’s legacy `service_role` key. The server calls the Supabase Data API. Keep the key in server-side secrets.
3. Start the server and verify an event submission appears in the admin panel. Supabase mode uses a separate database from local preview mode. If deploying publicly, set `PUBLIC_ORIGIN` to the site’s HTTPS origin and configure the host to forward that host header to Node. `HOST=0.0.0.0` can be used when your deployment platform requires it.

The current schema holds one response per browser per event for the active round. In `/admin`, choose **Reset responses** and confirm **Start new round** when you are ready for the next week. The previous round is archived in the database, and all three event forms start blank. If you set up a different Supabase project, also apply `supabase/migrations/20261209031904_weekly_response_reset.sql`.

## Deploy on Netlify

1. Import the GitHub repository as a new Netlify site. The repository’s `netlify.toml` sets the build command, publish directory, and functions directory. A static ZIP upload does not deploy the API functions.
2. Add these environment variables to Netlify before deploying. Allow them to be available to Functions when your plan offers per-scope settings.

   | Variable | Value |
   | --- | --- |
   | `SUPABASE_URL` | `https://zwfunqfjhwvytuftahrk.supabase.co` |
   | `SUPABASE_SECRET_KEY` | The project’s server-only Supabase secret key |
   | `KINGDOM_ADMIN_PASSWORD` | A password you choose for the live admin panel |
   | `KINGDOM_SESSION_SECRET` | A separate random secret of at least 32 characters |

   To generate the session secret locally, run `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Set these values in Netlify, outside the source code. Hosted admin cookies expire after eight hours. Signing out clears the browser cookie. Changing either admin secret invalidates previously issued cookies.
3. Deploy, submit a test response, and verify it appears in `/admin`. The database migration for this project is already applied.
