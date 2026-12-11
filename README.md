# FlowGuard

Real-time queue management and counter allocation MVP built with React, Vite, Tailwind CSS, Node.js, Express, MongoDB/Mongoose, Socket.IO, JWT, and bcrypt.

## Structure

- `client/` — React + Vite + Tailwind CSS frontend (`http://localhost:5173`)
- `server/` — Node.js + Express + Mongoose + Socket.IO backend (`http://localhost:5000`)
- `.env.example`, `server/.env.example`, `client/.env.example` — Environment variable templates

## Prerequisites

- Node.js 20+
- MongoDB running locally (or a MongoDB connection URI)

## Setup & Run

1. Install dependencies:
   ```bash
   npm run install:all
   ```

2. Configure environment files (do not commit `.env` files):
   ```powershell
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   ```
   Set a strong `JWT_SECRET` in `server/.env` (and optional `SEED_ADMIN_PASSWORD` / `SEED_OPERATOR_PASSWORD`).

3. Seed demo data (1 location, 3 services, 3 counters, super_admin + admin + operator accounts, today's open service day, and 6 multi-state tickets):
   ```bash
   npm run seed
   ```

4. Start client and server in development:
   ```bash
   npm run dev
   ```
   - Customer Check-In: `http://localhost:5173/check-in` (or `/`)
   - Public Queue Board: `http://localhost:5173/board`
   - Staff Login: `http://localhost:5173/login` (`superadmin@flowguard.local` / `admin@flowguard.local` / `operator@flowguard.local`)
   - Super Admin Console: `http://localhost:5173/super-admin`
   - Admin Operations Console: `http://localhost:5173/admin`
   - Counter Desk: `http://localhost:5173/workspace`
   - Health Check: `http://localhost:5173/health` (`GET /api/v1/health`)

## Documentation

- [Project Plan & Architecture](docs/PROJECT_PLAN.md)
- [Deployment Guide (Vercel + Render + MongoDB Atlas)](docs/DEPLOYMENT.md)

## Safe Demo Reset

To cleanly reset demo tickets and service days for `MAIN` back to the initial expo state (blocked in `NODE_ENV=production` or on non-local MongoDB URIs unless `--force` is passed):

```bash
npm run demo:reset
```

Reload any open browser tabs (or wait for the next event/refresh) after resetting.

## 3–5 Minute Expo Demo Sequence

1. **Setup two windows**:
   - Window A (Public Display): `http://localhost:5173/board` (already shows `A-002` serving at Counter 1, `D-004` called at Counter 2, and `G-003` / `A-005` waiting).
   - Window B (Staff): Sign in at `/login` as `operator@flowguard.local` (or `admin@flowguard.local`) and open `/staff`, then `/workspace` (Counter 1).
2. **Check-in & workload allocation (~1 min)**:
   - Open `/check-in` in a third tab (or Window B briefly) and submit **General Inquiry** (`G`).
   - Show the issued ticket (`G-007`), assigned to Counter 1 (`~23 min` approx wait), and observe Counter 1's waiting queue and `/board` update live.
   - *(Optional)* Open Counter 3 (`0 min` workload) on `/staff`, submit another check-in, and show it routes immediately to Counter 3 (`~0 min` wait).
3. **Call, start serving & live public update (~1.5 min)**:
   - In `/workspace` on Counter 1, click **Complete** on `A-002`, then click **Call Next** (`G-003` moves to `called`), then **Start Serving** (`G-003` moves to `serving`).
   - Point out Window A (`/board`) updating live with **only** ticket numbers, counter names, and status (no visitor names, tokens, or IDs).
4. **Completion & reconnect recovery (~1 min)**:
   - Click **Complete** on `G-003` (moves to read-only **Completed & Cancelled Today**).
   - Stop the backend server (`Ctrl+C`), point out the **Reconnecting / Disconnected** banner on both windows, then restart `npm run dev:server` and show both windows reconnect and reload their REST snapshots automatically.

## Known Limitations

- **Approximate wait estimates**: Wait times use `ceil(sum of configured averageDurationMinutes)` for `waiting`, `called`, and `serving` tickets on the assigned counter—not live per-visit telemetry or ML predictions.
- **No automatic reassignment**: Once assigned to an open counter, tickets are not automatically moved if that counter later closes.
- **Single-location MVP**: Assumes one active location (`MAIN`) and in-memory Socket.IO (no Redis adapter/message broker for multi-instance horizontal scaling).
- **Reset scope**: `demo:reset` clears tickets and service days for the `MAIN` location; reload connected browser tabs if resetting while pages are open.

## Brand Assets & Background Video

- **Logo & Favicon:** `client/public/favicon.svg`, `client/public/logo-flowguard.svg`, and `client/src/components/BrandLogo.jsx`.
- **Ambient Background Video (Login & Public Pages):**
  - Active video: `client/public/media/gemini_generated_video_14568af0.mp4`
  - Poster / fallback: `client/public/media/flowguard-backdrop-poster.svg`
  - To swap the video, overwrite `client/public/media/gemini_generated_video_14568af0.mp4` or update `VIDEO_MP4_SRC` in `client/src/components/AmbientBackdrop.jsx`. If loading fails or `prefers-reduced-motion: reduce` is enabled, the static poster is shown automatically. Staff routes (`/admin`, `/workspace`) use a plain restrained background.

## Tests & Build

```bash
npm test
npm run build
```
