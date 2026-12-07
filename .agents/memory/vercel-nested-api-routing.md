---
name: Vercel nested API routing
description: Live Vercel behavior for this project's nested Express API endpoints.
---

Deeper admin API paths need explicit Vercel function handlers; the generic admin catch-all reached shallow routes but returned Vercel platform 404s for multi-segment paths.

**Why:** Live checks showed the session endpoint worked while round, pick, and range endpoints at greater path depth returned platform 404s.

**How to apply:** When adding nested API endpoints, add a matching filesystem handler and normalize the incoming URL to the Express route. Verify the deployed HTTP path after publishing, not only the local Express route.
