---
name: Neon backup limits
description: Current backup-schedule behavior observed for this project's linked Neon account.
---

The Jummy Contribution Neon project currently reports six hours of history retention, and Neon rejected automatic snapshot scheduling with “backup schedule creation is not enabled for this project.”

**Why:** The requested daily backup could not be configured on the current project, so promising daily recovery would be misleading.

**How to apply:** Recheck the provider and project plan before relying on scheduled snapshots or changing plans. Do not add an in-app scheduled database dump; use provider recovery or a one-time admin export.
