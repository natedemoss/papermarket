# Hosting for $0/month

PaperMarket runs at <https://www.natedemoss.dev/papermarket>.

| Piece | Service | Notes |
|---|---|---|
| Frontend | Vercel project `papermarket` (domain `papermarket-web.vercel.app`) | built to `/papermarket/` |
| API | A function in the same project | `apps/web/api/index.js` serves the Express app |
| Postgres | Neon free plan | 1 GB storage, 100 compute-hours/month, suspends when idle |
| `/papermarket` path | `vercel.json` in the `natedemoss.github.io` repo | rewrites to `papermarket-web.vercel.app/papermarket` |

There is no always-on server. Viewing markets or placing a trade syncs from Polymarket first if prices are more than 10 minutes old, and a Vercel cron syncs once a day.

## Setup

### 1. Database

Create a project at [neon.com](https://neon.com) in **AWS US East (N. Virginia)**, which is next to Vercel's default region. Neon gives you two connection strings: **direct** and **pooled** (its host contains `-pooler`).

Create `apps/api/.env` (ignored by Git) with the **direct** string:

```
DATABASE_URL="postgresql://..."
ADMIN_EMAIL="you@example.com"
ADMIN_PASSWORD="a strong password"
```

Then create the tables and the admin user, from the repo root:

```bash
npm install --legacy-peer-deps
npm run db:setup
```

The market sync needs the admin user to exist. Run `npm run db:setup` again after any change to `schema.prisma`; it also resets the admin password to the one in `.env`.

### 2. Vercel environment variables

In the `papermarket` project (Root Directory `apps/web`), set these for Production:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the **pooled** Neon string |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CRON_SECRET` | three different long random strings |
| `FRONTEND_URL` | `https://www.natedemoss.dev/papermarket` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | only for Google sign-in |

Generate a random string with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`VITE_API_URL` and `VITE_GOOGLE_AUTH_URL` are no longer used and can be deleted.

For Google sign-in, add this authorized redirect URI in the Google Cloud console:
`https://www.natedemoss.dev/papermarket/api/auth/google/callback`

### 3. Deploy

1. Deploy this repo, then check that `https://papermarket-web.vercel.app/papermarket/api/health` returns `{"status":"ok"}` and that `/papermarket/markets` lists markets.
2. Deploy the `natedemoss.github.io` repo, which turns on `natedemoss.dev/papermarket`.

## Limits to watch

- Vercel's Hobby plan is for non-commercial use.
- Neon's free storage is 1 GB. Old markets with no trades can be pruned if it fills.
- The first visit after a quiet spell is slower while the function and database wake up.
