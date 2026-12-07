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

Static pages and assets are in `public/`. Vercel routes `/admin` to the admin page and uses `api/[...route].js` for the API. Set the same environment variables in Vercel before enabling admin or data features.

## Data safety

Starting a new round archives the previous round, including picks. Archiving does not permanently delete records. No Firebase data is imported or removed. Use Neon’s own backup and restore controls for database-level recovery; the app does not create its own database dumps.
