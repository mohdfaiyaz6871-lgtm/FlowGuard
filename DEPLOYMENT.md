# FlowGuard — Free-Tier Deployment Guide

Target free architecture:
- **Database:** MongoDB Atlas (M0 Free Tier)
- **Backend API & Socket.IO:** Render Web Service (`server/`, Free Plan)
- **Frontend SPA:** Vercel (`client/`, Hobby Free Plan)

---

## 1. MongoDB Atlas Setup (Free M0)

1. Create a free **M0** cluster in MongoDB Atlas.
2. Create a database user with read/write access to the `flowguard` database.
3. Under **Network Access**, allow connections from Render (`0.0.0.0/0`, since Render free-tier outbound IPs are dynamic) secured by your strong Atlas database credentials and TLS.
4. Copy your connection URI:
   ```text
   mongodb+srv://<username>:<password>@<cluster>.mongodb.net/flowguard?retryWrites=true&w=majority
   ```

### Seed Initial Production Data
Run the seed script once from your machine against your Atlas URI (never commit `.env` files or real passwords):
```powershell
$env:MONGODB_URI="mongodb+srv://<username>:<password>@<cluster>.mongodb.net/flowguard?retryWrites=true&w=majority"
$env:SEED_SUPERADMIN_PASSWORD="StrongSuperAdminPassword!"
$env:SEED_ADMIN_PASSWORD="StrongAdminPassword!"
$env:SEED_OPERATOR_PASSWORD="StrongStaffPassword!"
npm run seed
```
*(Note: `npm run demo:reset` refuses non-local `MONGODB_URI` or `NODE_ENV=production` unless `--force` is passed.)*

---

## 2. Render Backend Configuration (`render.yaml` — Free Plan)

The root [render.yaml](render.yaml) Blueprint explicitly sets `plan: free`:

- **Type:** `web`
- **Name:** `flowguard-api`
- **Runtime:** `node`
- **Plan:** `free`
- **Root Directory:** `server`
- **Build Command:** `npm install`
- **Start Command:** `npm start` (`node src/index.js`)
- **Health Check Path:** `/api/v1/health`

### Required Render Environment Variables

| Variable | Description |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB Atlas connection string (`sync: false`) |
| `JWT_SECRET` | Random secret string (32+ chars, `sync: false`) |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`) |
| `CLIENT_ORIGIN` | Deployed Vercel URL, e.g. `https://flowguard.vercel.app` (comma-separated if multiple, `sync: false`) |
| `LOCATION_TIMEZONE` | IANA timezone for daily service-day rollover (default `UTC`, e.g. `Asia/Kolkata`) |

*(Render injects `PORT` automatically; `server/src/index.js` reads `process.env.PORT`.)*

### Health-Check Endpoint
Once deployed, verify:
```text
GET https://<your-render-service>.onrender.com/api/v1/health
```
Expected `200 OK` JSON response:
`{"status":"ok","service":"flowguard-server","database":"connected","uptimeSeconds":...,"timestamp":"..."}`

### Free-Tier Limitations & Billing Verification Notes
- **Why billing previously triggered:** In Render Blueprints (`render.yaml`), omitting `plan` falls back to a paid default compute tier, triggering *"Payment Information Required"*. Setting `plan: free` resolves that misconfiguration.
- **Account-level verification:** Even with `plan: free`, Render may still ask newly created or flagged accounts/workspaces to verify identity with a payment method before running Blueprint (`render.yaml`) deployments.
- **No-card fallback if Render Blueprint still prompts:** Instead of **Blueprints**, create the service manually in Render via **New + → Web Service**, connect `mohdfaiyaz6871-lgtm/FlowGuard` (`main` branch), select the **Free** instance type, set **Root Directory** `server`, **Build Command** `npm install`, **Start Command** `npm start`, **Health Check Path** `/api/v1/health`, and enter the 6 environment variables above.
- **Free instance spin-down & limits:** Render free web services allocate `0.1 CPU` and `512 MB RAM`, spin down after 15 minutes of inactivity (causing a 30–60s cold start on the first request), and suspend if monthly free bandwidth is exceeded without a card on file.

---

## 3. Vercel Frontend Configuration (`client/`)

[client/vercel.json](client/vercel.json) rewrites all routes to `/index.html` so refreshing `/board`, `/check-in`, `/login`, `/workspace`, `/admin`, or `/super-admin` works without 404s.

1. Import `mohdfaiyaz6871-lgtm/FlowGuard` in Vercel with:
   - **Root Directory:** `client`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. Set Vercel Environment Variable:
   - `VITE_API_URL=https://<your-render-service>.onrender.com` *(no trailing slash)*
3. Copy your deployed Vercel URL into Render's `CLIENT_ORIGIN` environment variable and trigger a Render deploy if updated.

---

## 4. End-to-End Live Verification Checklist

- [ ] `GET https://<render-url>/api/v1/health` returns `200` with `"database": "connected"`.
- [ ] `https://<vercel-url>/check-in` and `/board` load cleanly and refresh without 404 errors.
- [ ] Staff sign-in at `/login` routes Super Admin → `/super-admin`, Admin → `/admin`, and Staff → `/workspace`.
- [ ] Creating a ticket on `/check-in` updates `/workspace`, `/admin`, and `/board` in real time over Socket.IO.
