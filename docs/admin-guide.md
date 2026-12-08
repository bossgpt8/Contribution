# Admin guide

## Sign in

Open `/admin` and use the shared admin password. Sign-in expires after eight hours. The password is kept in the deployment’s secret settings, not in the page source.

## Create boxes

Choose a start and end number from 1 to 100. You can list numbers to skip, separated by commas, and give the round a name. The preview shows how many boxes will be created.

Turn on **Repeat numbers** to make multiple boxes for each number. For example, numbers 1 to 3 repeated twice create boxes numbered 1, 1, 2, 2, 3, 3. Choose 2 to 20 copies. When adding to the current round, existing copies count toward the selected total and only missing copies are added.

- **Add to current round** keeps existing boxes. With repeats enabled, it adds only missing copies up to the selected total.
- **Create a new round** asks for confirmation when a round is active. The old round is archived.
- **Pause public board** hides the boxes and blocks new picks while preserving existing picks. Visitors see a pause notice until you resume the round.
- **Resume public board** makes the same round and its available boxes visible again.
- **Archive current round** closes the round without permanently deleting its boxes, picks, or history.
- **Delete round permanently** is available for archived rounds. It requires a full backup download, confirmation, and typing the round name. It removes the round’s boxes, picks, and notification records from the app; its audit entry remains.

Numbers are shuffled when boxes are created and remain fixed after a pick. Repeated boxes with the same number are separate boxes and can be picked by different visitors.

## Review picks

The Picks tab shows each number, name, and pick time. Search by name or number, sort by number or pick time, copy the list, download a CSV, or print it.

Use **Fix name** for a typo. Use **Release** only when a pick must be undone; the original record remains in history and that number becomes available again.

## History and notifications

History lists recorded actions and archived rounds. Select **View round** to review an archived round’s picks or restore it. Use **Delete permanently** beside the archived round to remove it after the required backup and confirmations. The current round is archived before restoring another round.

Use **Download full backup** for a manual JSON export of rounds, boxes, picks, notification records, and the audit log. The app forces a backup download before archiving, replacing, restoring, or permanently deleting a round. Keep the downloaded file somewhere safe; this export does not restore itself into Neon.

The Notifications tab shows whether each WhatsApp message was sent, is waiting for retry, or failed.

## Recovery

Round replacement, archiving, and restoring a prior round preserve records in the app. Permanent deletion removes the selected archived round and its picks from the app; recovery then requires the downloaded JSON backup or Neon’s restore controls. Test Neon recovery against a separate branch before changing the app’s connection. This connected free project currently has six hours of history retention; Neon does not allow daily snapshot schedules for it.
