import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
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

/** Kept apart from the index, which can be rebuilt from the documents. The history cannot. */
export class History {
  private readonly db: Database.Database;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.db = new Database(join(dataDir, "history.db"));
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.db.pragma("secure_delete = ON");
    this.db.exec(SCHEMA);
  }

  static exists(dataDir: string): boolean {
    return existsSync(join(dataDir, "history.db"));
  }

  add(entry: Omit<HistoryEntry, "at">): void {
    this.db.transaction(() => {
      const id = this.db.prepare(
        "INSERT INTO queries (at, client, query, filters, evidence, latency_ms) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(new Date().toISOString(), entry.client, entry.query, JSON.stringify(entry.filters), entry.evidence, entry.latencyMs)
        .lastInsertRowid;
      const add = this.db.prepare("INSERT INTO citations (query_id, position, citation_id, path, hit) VALUES (?, ?, ?, ?, ?)");
      entry.citations.forEach((hit, position) => add.run(id, position, hit.citationId, hit.path, JSON.stringify(hit)));
    }).immediate();
  }

  /** Newest first. */
  list({ search, from, to, limit }: HistoryFilter): HistoryEntry[] {
    const rows = this.db.prepare(`SELECT id, at, client, query, filters, evidence, latency_ms AS latencyMs FROM queries
      WHERE (@search IS NULL OR instr(lower(query), lower(@search)))
        AND (@from IS NULL OR at >= @from) AND (@to IS NULL OR at <= @to)
      ORDER BY id DESC LIMIT @limit`).all({ search: search ?? null, from: from ?? null, to: to ?? null, limit });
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

  /** Deletes the queries before an ISO date, or all of them. Returns how many. */
  purge(before?: string): number {
    return this.db.prepare("DELETE FROM queries WHERE @before IS NULL OR at < @before").run({ before: before ?? null }).changes;
  }

  close(): void {
    this.db.close();
  }
}

export const daysAgo = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();
