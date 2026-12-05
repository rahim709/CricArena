# CricArena — SPL Auction

Responsive Next.js frontend written in TypeScript with a separate MongoDB backend and admin login. Players, teams, auction state and administrator accounts are stored on the server.

## Start

Requires Node.js 22+.

Terminal 1:

```bash
cd ../CricArena-Backend
npm install
npm run db:seed
npm run dev
```

Terminal 2, in the frontend directory:

```bash
npm install
npm run dev
```

Open http://localhost:3000 for the public SPL landing page. Visit http://localhost:3000/admin to sign in and run the auction. The configured admin email/phone and password are in the ignored `CricArena-Backend/.env` file (`ADMIN_USERNAME` and `ADMIN_PASSWORD`). The database account and auction admin account are separate credentials.

This workspace already has local environment files configured. On a fresh checkout, copy the example environment files, supply MongoDB credentials and a strong admin password, and configure BACKEND_URL on the frontend server. Never put database or Supabase secrets in a NEXT_PUBLIC_ variable.

## MongoDB data

The backend uses the `cricarena` database with separate `players`, `teams`, and `admins` collections. Supporting collections hold auction metadata, admin sessions, login throttling, and admin audit events.

`npm run db:seed` inside `backend` imports all 115 original players and seven teams, or the existing file-backed auction if present. Seeding does not overwrite an existing MongoDB auction. Admin passwords are hashed, and only logged-in admins can perform auction actions or export backups. The frontend displays API data and polls for updates every twelve seconds; it has no embedded roster or browser-based persistence.

**Upload status:** the Atlas connection attempt from this workspace failed because network/DNS access is restricted. The implementation is configured, but the remote upload is not confirmed. Run the seed command from a machine that can reach Atlas.

The optional Settings action **Import browser auction to server** explicitly imports data saved by the original HTML version. It preserves the original browser copy.

## Checks

```bash
npm test
npm --prefix ../CricArena-Backend test
npm run build
```

The backend repository and API documentation are in [../CricArena-Backend/README.md](../CricArena-Backend/README.md). It has its own Git repository and is ignored by the frontend repository. A GitHub remote has not been created.

`BACKEND_URL` defaults to `http://127.0.0.1:4000`. Browsers access only the Next.js app; its server forwards requests and secure session cookies to the backend. Use HTTPS and `COOKIE_SECURE=true` in production.

Cross-origin requests and OPTIONS preflight are supported by both API layers. Restart both development servers after updating this code. Admin authentication is still required for auction changes.

## Public page and live status

Visitors can follow the auction at `/` without logging in. The page shows Upcoming, Live or Complete, a scheduled start/countdown, the currently bidding player and leading team while Live, plus expandable purchased-player lists for every team. It refreshes from the backend every twelve seconds.

In `/admin`, use **What your fans see** in Settings to choose the public status, set the scheduled time, and optionally add an announcement, then click **Update public page**. An Upcoming auction switches to Live on the first public/admin refresh at or after its scheduled start. Viewer refreshes run every 12 seconds; no admin needs to be signed in. Mark Complete when the auction finishes. Existing auctions default to Upcoming until an admin updates them. No database reset or reseed is required.

## Player images

Local photos are in `public/assets/players/bowler`, with empty `batsman` and `AR` folders ready for their photos. The circular default cricket avatar is used for players without an assigned image. Five exact bowler matches are wired into both admin and public views; eight uncertain names are preserved in `bowler/unmatched` pending confirmation.

To upload images to the configured Supabase bucket and link them to MongoDB players, run `npm run photos:upload` **from the backend folder**. This workspace could not reach Supabase, so remote uploads remain unconfirmed. See the backend README for the mapping inventory and upload report.

The supplied team poster logos are in `public/assets/teams`, with matching paths provided by the backend. The public navbar matches the admin navy header, and the full league name is enlarged in both headers. Existing team/player data and auction results are preserved.

Team cards use white backgrounds. Admin and public squad player lists start collapsed and open when clicked. Edit Player includes an optional image picker and preview, with a 15 MiB limit. Permanent deletion requires typing `DELETE`; the player is also removed from undo history. Restart both servers to load the backend upload route and updated confirmation rules.

The admin display name are provided by the backend configuration. Sign out displays the admin's name in a larger font. Admin player portraits have an image-level Change photo control; use it in the editor to select a replacement, then Save Changes to upload.


## Separate repositories

The intended layout is two sibling folders on the Desktop: `CricArena/` for the frontend and `CricArena-Backend/` for the backend. Each has its own .gitignore; server environment files stay private. To move the existing nested backend, stop running development servers and run `npm run backend:separate` from CricArena. The command preserves the backend Git history and local files, and refuses to overwrite an existing target. Until it runs, the backend remains in `CricArena/backend/`.

After the move, `npm run dev:all` from CricArena automatically finds the sibling backend. You can also start each repository independently with `npm run dev`. The frontend still uses BACKEND_URL=http://127.0.0.1:4000 locally. Photo upload scripts detect the sibling CricArena assets folder, or you can explicitly set PLAYER_ASSETS_DIR.

## TypeScript

The frontend pages and components use .tsx, API routes and libraries use .ts, and shared auction models live in lib/types.ts. Strict type checking is enabled. Run `npm run typecheck`, `npm test`, and `npm run build` before deploying. The independent backend remains JavaScript. The frontend test runner uses a TypeScript loader because some Node.js 22 builds do not include native type stripping.

 
## Publish the separate repositories

Run `npm run push:github` from CricArena in a terminal authenticated with GitHub. It applies the backend ignore rules, commits each folder separately, and pushes main to rahim709/CricArena and rahim709/CricArena-Backend. It never force-pushes and refuses to change an origin that points to another repository. Use `npm run push:github -- --check` to inspect the selected folders without changing Git state.

The backend production environment template is scripts/backend.production.env.example; the publish command also copies it to the backend as .env.production.example. Set actual values in the hosting dashboard. Configure BACKEND_URL on the frontend server. SITE_URL is optional. Keep MongoDB and Supabase credentials on the backend. Rotate credentials previously shared in chat before deploying.

The frontend uses one server-side BACKEND_URL for all auth, auction, upload, and public-feed proxy requests. API-token protection is disabled by running `npm run backend:disable-token` from the frontend; the publish command also applies this change. Admin login and all administrative permissions stay enforced. Redeploy both services after this change.

To install the automatic scheduled-start backend update, run `npm run backend:scheduled-live` from CricArena, then restart or redeploy the backend. The publish command also applies it. The transition is saved atomically in MongoDB and audited; Live and Complete auctions are left unchanged. On serverless hosting, if nobody is viewing, the transition runs on the next request.

Bidding controls (team selection, bid changes, Sold and Unsold) require Live status in both the frontend and backend. Player preparation and settings remain available before the start. The publish command installs this backend guard along with scheduled start; `npm run backend:live-controls` applies just the guard locally.
