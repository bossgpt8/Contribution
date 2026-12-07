---
name: WhatsApp bot webhook
description: Contract for sending contribution pick notifications to the separate Baileys bot.
---

The bot project reports a backend `POST /api/contribution-pick` endpoint that reuses its existing Baileys connection. It reads `CONTRIBUTION_WEBHOOK_SECRET` and can optionally select an account with `CONTRIBUTION_BOT_ID`. The contribution app sends its `BOT_SECRET` as a Bearer token; these values must match.

**Why:** The contribution app and the separate bot project must agree on the webhook path and authentication contract.

**How to apply:** Point `BOT_URL` at the deployed HTTPS endpoint and keep the matching secret in both server-side environment settings. Do not expose it in either frontend or commit it to GitHub.
