# CricArena — SPL Auction

Next.js with strict TypeScript, a separate MongoDB backend, admin-only auction controls and a public viewer page.

## Local development

Requires Node.js 22+. Install frontend dependencies with `npm ci`, and install the sibling backend's dependencies in `../CricArena-Backend`. Configure MongoDB, admin details and Supabase in that backend's ignored .env.

From this frontend folder:

```bash
npm run dev
```

The command starts only the frontend on port 3000. Start the backend separately with `npm run dev` in `../CricArena-Backend`. Set BACKEND_URL in the frontend .env.local to the backend's PORT (for example, http://127.0.0.1:5001). Install backend dependencies with npm install before starting the services.

For separate terminals, use PORT in the backend .env and the matching BACKEND_URL in the frontend .env.local. `npm run dev:frontend` is an alias for the frontend-only `npm run dev`. Local backend binding supports phone access on the same LAN.

Frontend and backend must use different ports. Alternatively, start both from the frontend folder with `npm run dev:all`. Only this combined launcher uses DEV_BACKEND_PORT and DEV_FRONTEND_PORT:

```bash
DEV_FRONTEND_PORT=3000 DEV_BACKEND_PORT=5001 npm run dev:all
```

The launcher connects the frontend API and WebSocket configuration to the selected backend port and rejects matching ports before starting either service.

## Bid saves and live status

Admin price changes render immediately and persist as a local draft. A 250 ms debounce combines rapid clicks into one save. Unchanged and reverted drafts produce no writes. Pending failures retry with backoff. Sold/Unsold sends the latest amount and team atomically, without waiting for the debounce.

The backend validates admin sessions, player identity, price, purse, category quota and auction version. Player selection and bidding require the saved status to be Live. Unsaved Settings selections and the browser countdown do not authorize bidding. Upcoming auctions with a start time activate automatically when due; active WebSocket connections schedule that check.

Backend snapshots declare their bid protocol capabilities. An outdated backend disables bidding and reports that the auction service needs an update instead of repeatedly submitting unsupported actions.

## WebSocket updates

SSE has been removed. The browser obtains the WebSocket address from /api/auction/socket-config, derived from the server-side BACKEND_URL. One WebSocket connection receives full public snapshots. Viewers render pushed data directly without a fetch per price update. Admins reload their protected view on notifications, preserving pending local drafts.

The backend watches auctions, players and teams with MongoDB change streams. Writes from any backend instance, and valid direct database edits, notify connected viewers. Duplicate snapshots are suppressed. Public sockets cannot mutate data or access admin accounts/history. Admin actions remain authenticated HTTP requests.

Connections use heartbeats and reconnect with backoff, receiving current data after reconnecting. There is no recurring viewer data-polling interval.

## Separate backend deployment

To install the matching API and WebSocket server into the actual sibling backend repository:

```bash
npm run backend:websocket
cd ../CricArena-Backend
npm ci
```

Deploy the backend update before deploying this frontend. On the frontend hosting service, configure:

```env
BACKEND_URL=https://your-backend-domain.com
```

MongoDB, admin and Supabase secrets belong only in backend hosting configuration. Never commit real .env files. The shared API token is disabled; admin authentication stays enabled. SITE_URL is optional for shared-link metadata.

## Checks

```bash
npm run typecheck
npm test
npm run build
```

`npm run dev:prepare` applies the permanent backend patch without opening ports. Run `npm run test:backend` to execute tests directly in CricArena-Backend. `npm run test:backend:patch` checks the patch in an isolated test fixture; that fixture is never used to serve the application. Local tests include a real WebSocket protocol handshake over an in-memory socket, plus simulated MongoDB change streams. They do not verify live Atlas connectivity.

Generated runtime files, dependencies, credentials, local uploads, caches and reports are excluded from Git. Source code, tests, public assets and dependency lockfiles are versioned.

The publishing command remains available for explicit use; preparing or starting local development does not push anything to GitHub.
