# Jummy Contribution

A contribution-number picker with a public claim page and a protected admin workspace.

## Run in Replit

The `Frontend Server` workflow starts the Express app on port 5000. Install dependencies with `npm install`, then start it with `npm start`.

## Connect the Neon database

1. Add `NEON_DATABASE_URL` to Replit Secrets. The app does not fall back to the Replit-managed database.
2. Add a strong `ADMIN_PASSWORD`. The admin password is verified on the server and is never shipped to the browser.
3. Ensure `SESSION_SECRET` is available.
4. Run `npm run db:migrate`. The first migration is additive; it stops if it finds existing app tables without its migration record rather than altering them automatically.
5. Open `/admin`, sign in, and create the first round.

Optional variables for WhatsApp notifications and contact links are listed in `.env.example`. Never commit real values.

## Checks

- `npm test` runs the range-generation and session-security unit tests.
- `npm run db:migrate` applies the schema in `db/schema.sql`.
- `GET /api/health` reports whether the configured Neon database is reachable.

## Deployment

Static pages and assets are in `public/`. Vercel routes `/admin` to the admin page and uses `api/[...route].js` for the API.

Required in Vercel: `NEON_DATABASE_URL`, `ADMIN_PASSWORD`, and `SESSION_SECRET`. Keep `SESSION_SECRET` stable across deployments; changing it invalidates existing visitor cookies, so those browsers will no longer be recognized as having their saved pick.

For WhatsApp notifications, also set `BOT_URL`, `BOT_SECRET`, and `ADMIN_WHATSAPP_NUMBER`. On Vercel, `CRON_SECRET` is needed only when an external scheduler is configured to call `/api/cron/notifications`. `SHARE_WHATSAPP_NUMBER` and `DEVELOPER_WHATSAPP_NUMBER` are optional public contact values. `PG_POOL_MAX` is optional tuning (default `5`); do not set `NEON_DATABASE_SSL=disable` in production.

Set values in Vercel’s environment settings, never in GitHub. Use a separate Neon branch for Preview deployments if they should not share live contribution data.

## Data safety

Starting a new round archives the previous round, including picks. Archiving does not permanently delete records. The admin can download a full JSON export, and the app forces a download before archiving, replacing, or restoring a round. This export is a manual copy, not a scheduled database backup.

Neon owns database-level recovery. The connected free project currently has six hours of history retention, and Neon rejected enabling daily scheduled snapshots for this project. Do not rely on it for daily backups. Daily snapshots require a Neon plan/project configuration that supports backup schedules; confirm any plan change or cost before enabling one. For recovery, use Neon’s restore controls and test against a separate branch before changing the app’s connection.
