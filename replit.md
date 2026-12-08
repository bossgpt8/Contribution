# Jummy Contribution

## Overview

A contribution-number picker with a public page for choosing a number and a separate admin workspace for managing rounds, picks, history, and WhatsApp notifications.

## Run locally or in Replit

- Install dependencies with `npm install`.
- Start the app with `npm start` (port 5000).
- Run the database schema once with `npm run db:migrate`.
- Run unit tests with `npm test`.

The app serves the public page at `/` and the admin workspace at `/admin`.

## Required environment variables

Set these in Replit Secrets or the deployment environment. Do not commit real values:

- `NEON_DATABASE_URL` — Neon PostgreSQL connection string. The app intentionally does not fall back to another database.
- `ADMIN_PASSWORD` — shared admin password; checked only by the server.
- `SESSION_SECRET` — signs visitor and admin session cookies.

Optional:

- `BOT_URL`, `BOT_SECRET`, `ADMIN_WHATSAPP_NUMBER` — secured webhook for pick notifications.
- `SHARE_WHATSAPP_NUMBER` — WhatsApp recipient for the public share action. When absent, WhatsApp opens with the message and lets the visitor choose a recipient.
- `DEVELOPER_WHATSAPP_NUMBER` — direct “Contact developer” WhatsApp link. When unset, the link opens WhatsApp with a support message and lets the visitor choose a recipient.
- `CRON_SECRET` — protects `/api/cron/notifications` when a deployment scheduler calls it.

## Data and privacy

- `db/schema.sql` defines rounds, boxes, picks, the append-only admin history, and the notification outbox.
- Apply the schema with `npm run db:migrate` after `NEON_DATABASE_URL` is set.
- Public box responses do not include other participants’ names or hidden numbers.
- Pausing the active round hides its public board and blocks new picks. Existing picks remain saved and become visible on the board again after resuming.
- Use the shared branded modal for admin confirmations and text entry. Avoid browser-native alert, confirm, or prompt dialogs.
- A signed, long-lived browser cookie lets a visitor return to their own pick. Clearing that cookie creates a new anonymous browser session; it cannot prove a real person’s identity.
- Replacing or archiving a round preserves its records. Permanent deletion is limited to archived rounds and requires a full backup plus explicit confirmation; it removes boxes, picks, and notification records while retaining the audit event.
- No Firestore data is migrated or deleted by this app. Confirm any old data before deciding whether it should be carried over.

## WhatsApp notification contract

After a pick is saved, the server queues a `pick.created` notification and sends a JSON POST to `BOT_URL` with an `Authorization: Bearer <BOT_SECRET>` header. The body includes the recipient and pick name, number, time, and round name. Failed sends retry with increasing delays, up to eight attempts. On Replit, a background worker checks the queue every 30 seconds. Other serverless deployments should schedule an authenticated GET to `/api/cron/notifications` with `Authorization: Bearer <CRON_SECRET>`.

## Hosting

- Replit preview runs the Express server through the `Frontend Server` workflow.
- `api/[...route].js` exposes shallow API paths to Vercel; deeper API paths need explicit function files under `api/`. Static pages and assets live in `public/`.
- Set the same required environment variables in Vercel before using data or admin features.