/**
 * Which way to sync, from three clocks this device keeps and the time the
 * saved copy was written. Times are milliseconds.
 *
 *   localAt     when this device's plans last changed
 *   pushedAt    when this device last saved them up
 *   lastSyncAt  when this device last synced at all (0: never)
 *
 * The newest save wins. A device syncing for the first time takes what's
 * saved rather than overwriting it with whatever it had (the demo, say);
 * the app offers an undo for that.
 */
export function decide({ remoteAt, localAt = 0, pushedAt = 0, lastSyncAt = 0 }) {
  if (remoteAt == null) return 'push'; // nothing saved yet
  if (!lastSyncAt) return 'pull';
  if (remoteAt > Math.max(localAt, pushedAt)) return 'pull'; // another device saved since
  if (localAt > pushedAt || localAt > remoteAt) return 'push'; // changed here since
  return 'none';
}
