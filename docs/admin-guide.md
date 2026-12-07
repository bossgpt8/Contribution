# Admin guide

## Sign in

Open `/admin` and use the shared admin password. Sign-in expires after eight hours. The password is kept in the deployment’s secret settings, not in the page source.

## Create boxes

Enter the first and last number. You can list numbers to skip, separated by commas, and give the round a name. The preview shows how many boxes will be created.

- **Add to current round** keeps existing boxes and skips duplicate numbers.
- **Create a new round** asks for confirmation when a round is active. The old round is archived.
- **Archive current round** closes the round without permanently deleting its boxes, picks, or history.

Numbers are shuffled when boxes are created and remain fixed after a pick.

## Review picks

The Picks tab shows each number, name, and pick time. Search by name or number, sort by number or pick time, copy the list, download a CSV, or print it.

Use **Fix name** for a typo. Use **Release** only when a pick must be undone; the original record remains in history and that number becomes available again.

## History and notifications

History lists recorded actions and archived rounds. Select **View picks** on an archived round to review its recorded picks. The Notifications tab shows whether each WhatsApp message was sent, is waiting for retry, or failed.

## Recovery

Round replacement and archiving preserve records in the app. For database-level recovery, use Neon’s backup and restore tools. Confirm a restore target before applying it.
