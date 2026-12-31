import Database from "better-sqlite3";

const WAIT_MS = 5000;

/** Opens a database that several processes can use at the same time. The caller closes it if this fails. */
export function prepareDatabase(db: Database.Database): void {
  const start = Date.now();
  for (;;) {
    try {
      db.pragma("journal_mode = WAL");
      break;
    } catch (error) {
      // SQLite does not wait for its turn in this change, unlike in the others. It happens when two
      // agents open a new project at once.
      if (!(error as { code?: string }).code?.startsWith("SQLITE_BUSY") || Date.now() - start > WAIT_MS) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  db.pragma("foreign_keys = ON");
  // Overwrites deleted text, which would otherwise stay in the file.
  db.pragma("secure_delete = ON");
}
