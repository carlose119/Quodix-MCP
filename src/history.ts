import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { prepareDatabase } from "./database.ts";
import type { Evidence } from "./search.ts";
import type { SearchHit } from "./store.ts";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS queries (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    client TEXT,
    query TEXT NOT NULL,
    filters TEXT NOT NULL,
    evidence TEXT NOT NULL,
    latency_ms INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS queries_at ON queries(at);
  CREATE TABLE IF NOT EXISTS citations (
    query_id INTEGER NOT NULL REFERENCES queries(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    citation_id TEXT NOT NULL,
    path TEXT NOT NULL,
    hit TEXT NOT NULL,
    PRIMARY KEY (query_id, position)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS citations_id ON citations(citation_id);
`;

export interface HistoryEntry {
  at: string;
  /** As reported by the agent, which may not report it. */
  client: string | null;
  /** The query sent by the agent. It may differ from the question of the user. */
  query: string;
  filters: { folder?: string; type?: string };
  evidence: Evidence;
  latencyMs: number;
  citations: SearchHit[];
}

export interface HistoryFilter {
  search?: string;
  /** ISO dates. Both limits are included. */
  from?: string;
  to?: string;
  limit: number;
}

/** Ignores case and accents, as the search of documents does. */
const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Kept apart from the index, which can be rebuilt from the documents. The history cannot. */
export class History {
  private readonly db: Database.Database;

  /** Deletes the entries older than the retention period now and every time the history is used. */
  constructor(dataDir: string, private readonly retentionDays: number) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.db = new Database(join(dataDir, "history.db"));
    try {
      this.prepare();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private prepare(): void {
    prepareDatabase(this.db);
    this.db.exec(SCHEMA);
    this.db.function("fold", { deterministic: true }, (text) => fold(String(text)));
    this.expire();
  }

  static exists(dataDir: string): boolean {
    return existsSync(join(dataDir, "history.db"));
  }

  private expire(): void {
    const before = new Date(Date.now() - this.retentionDays * 86_400_000).toISOString();
    if (this.db.prepare("SELECT 1 FROM queries WHERE at < ? LIMIT 1").get(before)) this.purge(before);
  }

  add(entry: Omit<HistoryEntry, "at">): void {
    this.expire();
    this.db.transaction(() => {
      const id = this.db.prepare(
        "INSERT INTO queries (at, client, query, filters, evidence, latency_ms) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(new Date().toISOString(), entry.client, entry.query, JSON.stringify(entry.filters), entry.evidence, entry.latencyMs)
        .lastInsertRowid;
      const add = this.db.prepare("INSERT INTO citations (query_id, position, citation_id, path, hit) VALUES (?, ?, ?, ?, ?)");
      entry.citations.forEach((hit, position) => add.run(id, position, hit.citationId, hit.path, JSON.stringify(hit)));
    }).immediate();
  }

  /** Adds the searches of another history that this one does not have. */
  importFrom(file: string): void {
    const other = new Database(file);
    try {
      const queries = other.prepare("SELECT * FROM queries ORDER BY id").all() as Record<string, unknown>[];
      const citations = other.prepare("SELECT * FROM citations WHERE query_id = ? ORDER BY position");
      const exists = this.db.prepare("SELECT 1 FROM queries WHERE at = @at AND query = @query");
      const addQuery = this.db.prepare(`INSERT INTO queries (at, client, query, filters, evidence, latency_ms)
        VALUES (@at, @client, @query, @filters, @evidence, @latency_ms)`);
      const addCitation = this.db.prepare(`INSERT INTO citations (query_id, position, citation_id, path, hit)
        VALUES (@query_id, @position, @citation_id, @path, @hit)`);
      this.db.transaction(() => {
        for (const { id, ...query } of queries) {
          if (exists.get(query)) continue;
          const queryId = addQuery.run(query).lastInsertRowid;
          for (const citation of citations.all(id) as object[]) addCitation.run({ ...citation, query_id: queryId });
        }
      }).immediate();
    } finally {
      other.close();
    }
  }

  /** Newest first. */
  list({ search, from, to, limit }: HistoryFilter): HistoryEntry[] {
    this.expire();
    const rows = this.db.prepare(`SELECT id, at, client, query, filters, evidence, latency_ms AS latencyMs FROM queries
      WHERE (@search IS NULL OR instr(fold(query), fold(@search)))
        AND (@from IS NULL OR at >= @from) AND (@to IS NULL OR at <= @to)
      ORDER BY at DESC, id DESC LIMIT @limit`).all({ search: search ?? null, from: from ?? null, to: to ?? null, limit });
    const citations = this.db.prepare("SELECT hit FROM citations WHERE query_id = ? ORDER BY position").pluck();
    return (rows as (Omit<HistoryEntry, "filters" | "citations"> & { id: number; filters: string })[]).map(({ id, filters, ...row }) => ({
      ...row,
      filters: JSON.parse(filters),
      citations: (citations.all(id) as string[]).map((hit) => JSON.parse(hit) as SearchHit),
    }));
  }

  /** A citation as it was returned, even if its document has changed since then. */
  citation(id: string): SearchHit | undefined {
    const hit = this.db.prepare("SELECT hit FROM citations WHERE citation_id = ? LIMIT 1").pluck().get(id) as string | undefined;
    return hit ? JSON.parse(hit) : undefined;
  }

  /** How many of these files are quoted in the history. */
  countCited(paths: string[]): number {
    const cited = this.db.prepare("SELECT 1 FROM citations WHERE path = ? LIMIT 1");
    return paths.filter((path) => cited.get(path)).length;
  }

  /**
   * Deletes the queries before an ISO date, or all of them. The text is "erased" when it is no longer
   * in the files either, which has to wait if another process is reading the history.
   */
  purge(before?: string): { deleted: number; erased: boolean } {
    const { changes: deleted } = this.db.prepare("DELETE FROM queries WHERE @before IS NULL OR at < @before")
      .run({ before: before ?? null });
    const erased = this.db.pragma("wal_checkpoint(TRUNCATE)", { simple: true }) === 0;
    return { deleted, erased };
  }

  close(): void {
    this.db.close();
  }
}
