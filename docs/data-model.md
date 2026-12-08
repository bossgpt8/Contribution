# Data model

The app stores all contribution-round data in Neon PostgreSQL.

## Tables

### `rounds`

One row per contribution round. At most one round can be active. Starting a new round marks the previous one archived instead of deleting it.

### `boxes`

One row per box occurrence in a round. `number` stores its displayed number, and `occurrence` distinguishes repeated copies of that number. `display_order` is set when the box is created. `current_pick_id` points to its active pick, if any. The public API never returns the hidden number for an unclaimed box.

### `picks`

One row per claim attempt that was accepted. It records the box, number, name, anonymous browser-session ID, and pick time. Releasing a pick sets `released_at`; it does not erase the original record. A correction updates the active name and writes the previous and new name to the audit log.

### `audit_log`

Append-only from application code. Records box-range creation, round archival, claims, name corrections, and releases with before/after details where relevant.

### `notification_outbox`

Stores each pick notification, delivery status, attempt count, next retry time, and the most recent error. The webhook secret is never stored in the database.

## Constraints

- Each number can appear up to 20 times within a round; each occurrence is unique.
- A box can have at most one active pick.
- A browser session can have at most one active pick per round.
- The database keeps released picks and archived rounds for review.

The browser-session rule prevents accidental repeat claims from the same saved cookie. It cannot establish a visitor’s real-world identity; clearing browser cookies creates a new anonymous session.
