import { createHash } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";
import { contactLabels, type Chunk } from "./chunk.ts";
import { prepareDatabase } from "./database.ts";
import type { Block, UnreadableReason } from "./parse.ts";
import { UserError } from "./project.ts";

/** Increase it whenever a table of the index changes. */
const INDEX_VERSION = 5;

const DROP_INDEX = `
  DROP TABLE IF EXISTS blocks;
  DROP TABLE IF EXISTS chunks;
  DROP TABLE IF EXISTS documents;
  DROP TABLE IF EXISTS chunks_fts;
  DROP TABLE IF EXISTS chunks_vec;
`;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    sha256 TEXT NOT NULL,
    unreadable TEXT,
    empty_pages TEXT NOT NULL DEFAULT '[]',
    ocr_pending INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS blocks (
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    kind TEXT NOT NULL,
    page INTEGER,
    ocr INTEGER,
    bbox TEXT,
    paragraph INTEGER,
    first_line INTEGER,
    last_line INTEGER,
    text TEXT NOT NULL,
    PRIMARY KEY (document_id, position)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    section TEXT NOT NULL,
    first_block INTEGER NOT NULL,
    last_block INTEGER NOT NULL,
    text TEXT NOT NULL,
    citation_id TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS chunks_document ON chunks(document_id);
  CREATE INDEX IF NOT EXISTS chunks_citation ON chunks(citation_id);
  CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(context, text, tokenize = 'unicode61 remove_diacritics 2');
  CREATE VIRTUAL TABLE IF NOT EXISTS chunks_vec USING vec0(embedding FLOAT[384] distance_metric=cosine);
  CREATE TRIGGER IF NOT EXISTS chunks_delete AFTER DELETE ON chunks BEGIN
    DELETE FROM chunks_fts WHERE rowid = old.id;
    DELETE FROM chunks_vec WHERE rowid = old.id;
  END;
`;

export interface StoredDocument {
  path: string;
  sha256: string;
  unreadable: UnreadableReason | null;
  emptyPages: number[];
  /** Some pages are images that could not be read yet, because the languages were not available. */
  ocrPending: boolean;
}

export interface ChunkFilter {
  /** Folder relative to the project, with forward slashes. Empty for all. */
  folder?: string;
  /** Lower-case file extension without the dot. */
  type?: string;
}

/** Depends on the format: PDF files have pages, DOCX files paragraphs, and the others lines. */
export interface Location {
  page?: number;
  /** The text was read from an image, so it may have mistakes. */
  ocr?: true;
  paragraphs?: [number, number];
  lines?: [number, number];
}

export interface SearchHit extends Location {
  /** Identifies this passage in this version of the document. */
  citationId: string;
  path: string;
  sha256: string;
  section: string[];
  text: string;
}

/** x, y, width and height in points, from the top left of the page. */
export type Box = [number, number, number, number];

export interface DocumentBlocks {
  id: number;
  path: string;
  sha256: string;
  blocks: { text: string; page: number | null; ocr: number | null; bbox: string | null; paragraph: number | null; firstLine: number | null }[];
}

const citationId = (path: string, sha256: string, chunk: Chunk): string =>
  `c_${createHash("sha256").update(JSON.stringify([path, sha256, chunk.firstBlock, chunk.lastBlock, chunk.text])).digest("hex").slice(0, 12)}`;

const FILTER = `document_id IN (
  SELECT id FROM documents
  WHERE (@folder IS NULL OR substr(path, 1, length(@folder)) = @folder)
    AND (@type IS NULL OR lower(substr(path, -length(@type))) = @type))`;

const filterValues = ({ folder, type }: ChunkFilter) => {
  return { folder: folder ? `${folder}/` : null, type: type ? `.${type}` : null };
};

export type DocumentContent = { blocks: Block[]; chunks: Chunk[]; emptyPages: number[] } | { unreadable: UnreadableReason };

export class DamagedIndexError extends UserError {
  constructor() {
    super('The index is damaged. Run "quodix sync --rebuild" to create it again. The history is kept.');
  }
}

const INDEX_FILE = "index.db";

const isDamage = (error: unknown): boolean => /^SQLITE_(NOTADB|CORRUPT)/.test((error as { code?: string }).code ?? "");

export class Store {
  readonly db: Database.Database;

  /** Opens an index to fill it again. A damaged one is deleted, because it can be rebuilt from the documents. */
  static rebuild(dataDir: string): Store {
    try {
      const store = new Store(dataDir);
      if (store.isHealthy()) return store;
      store.close();
    } catch (error) {
      if (!(error instanceof DamagedIndexError)) throw error;
    }
    for (const suffix of ["", "-wal", "-shm"]) rmSync(join(dataDir, INDEX_FILE + suffix), { force: true });
    return new Store(dataDir);
  }

  /** Whether opening this index would empty it, because an older version created it. Changes nothing. */
  static isOutdated(dataDir: string): boolean {
    let db: Database.Database | undefined;
    try {
      db = new Database(join(dataDir, INDEX_FILE), { readonly: true });
      return db.pragma("user_version", { simple: true }) !== INDEX_VERSION;
    } catch (error) {
      if (isDamage(error)) return false;
      throw error;
    } finally {
      db?.close();
    }
  }

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.db = new Database(join(dataDir, INDEX_FILE));
    try {
      this.prepare();
    } catch (error) {
      this.db.close();
      throw isDamage(error) ? new DamagedIndexError() : error;
    }
  }

  /** Checks the structure of the file. It takes longer with a large index. */
  isHealthy(): boolean {
    try {
      return this.db.pragma("quick_check", { simple: true }) === "ok";
    } catch (error) {
      if (isDamage(error)) return false;
      throw error;
    }
  }

  private prepare(): void {
    sqliteVec.load(this.db);
    prepareDatabase(this.db);
    if (this.version() !== INDEX_VERSION) {
      this.db.transaction(() => {
        // Another process may have updated it while this one waited.
        if (this.version() === INDEX_VERSION) return;
        // The next sync fills the index again from the documents.
        this.db.exec(DROP_INDEX + SCHEMA);
        this.db.pragma(`user_version = ${INDEX_VERSION}`);
      }).immediate();
    }
    // The setting is stored in the file. Writing it again would make readers wait for writers.
    if (!this.db.prepare("SELECT 1 FROM chunks_fts_config WHERE k = 'secure-delete'").get()) {
      this.db.exec("INSERT INTO chunks_fts (chunks_fts, rank) VALUES ('secure-delete', 1)");
    }
  }

  private version(): number {
    return this.db.pragma("user_version", { simple: true }) as number;
  }

  documents(): StoredDocument[] {
    const rows = this.db.prepare("SELECT path, sha256, unreadable, empty_pages AS emptyPages, ocr_pending AS ocrPending FROM documents ORDER BY path").all();
    return (rows as (Omit<StoredDocument, "emptyPages" | "ocrPending"> & { emptyPages: string; ocrPending: number })[])
      .map((row) => ({ ...row, emptyPages: JSON.parse(row.emptyPages), ocrPending: row.ocrPending === 1 }));
  }

  /** Replaces a document in one transaction, so readers see the old version or the new one. */
  replaceDocument(path: string, sha256: string, content: DocumentContent, ocrPending = false): void {
    this.db.transaction(() => {
      this.removeDocument(path);
      const unreadable = "unreadable" in content ? content.unreadable : null;
      const emptyPages = "unreadable" in content ? [] : content.emptyPages;
      const id = this.db.prepare("INSERT INTO documents (path, sha256, unreadable, empty_pages, ocr_pending) VALUES (?, ?, ?, ?, ?)")
        .run(path, sha256, unreadable, JSON.stringify(emptyPages), Number(ocrPending)).lastInsertRowid;
      if ("unreadable" in content) return;

      const addBlock = this.db.prepare(`INSERT INTO blocks
        (document_id, position, kind, page, ocr, bbox, paragraph, first_line, last_line, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      content.blocks.forEach((block, position) => addBlock.run(
        id, position, block.kind, block.page ?? null, block.ocr ? 1 : null, block.bbox ? JSON.stringify(block.bbox) : null,
        block.paragraph ?? null, block.lines?.[0] ?? null, block.lines?.[1] ?? null, block.text,
      ));

      const addChunk = this.db.prepare(
        "INSERT INTO chunks (document_id, section, first_block, last_block, text, citation_id) VALUES (?, ?, ?, ?, ?, ?)");
      const addText = this.db.prepare("INSERT INTO chunks_fts (rowid, context, text) VALUES (?, ?, ?)");
      for (const chunk of content.chunks) {
        const chunkId = addChunk.run(id, JSON.stringify(chunk.section), chunk.firstBlock, chunk.lastBlock, chunk.text,
          citationId(path, sha256, chunk)).lastInsertRowid;
        addText.run(chunkId, [path, ...chunk.section, ...contactLabels(`${chunk.section.join("\n")}\n${chunk.text}`)].join(" "), chunk.text);
      }
    }).immediate();
  }

  removeDocument(path: string): void {
    this.db.prepare("DELETE FROM documents WHERE path = ?").run(path);
  }

  chunksWithoutVector(limit: number): { id: number; path: string; section: string[]; text: string }[] {
    const rows = this.db.prepare(`SELECT c.id, d.path, c.section, c.text FROM chunks c JOIN documents d ON d.id = c.document_id
      WHERE c.id NOT IN (SELECT rowid FROM chunks_vec) ORDER BY c.id LIMIT ?`).all(limit);
    return (rows as { id: number; path: string; section: string; text: string }[])
      .map((row) => ({ ...row, section: JSON.parse(row.section) }));
  }

  addVectors(items: { id: number; vector: number[] }[]): void {
    // Another process may have replaced the chunk, or added its vector, while the model was running.
    const isPending = this.db.prepare(
      "SELECT 1 FROM chunks WHERE id = @id AND NOT EXISTS (SELECT 1 FROM chunks_vec WHERE rowid = @id)");
    const add = this.db.prepare("INSERT INTO chunks_vec (rowid, embedding) VALUES (?, ?)");
    this.db.transaction(() => {
      for (const { id, vector } of items) if (isPending.get({ id })) add.run(BigInt(id), new Float32Array(vector));
    }).immediate();
  }

  hasVectors(): boolean {
    return this.db.prepare("SELECT 1 FROM chunks_vec LIMIT 1").get() !== undefined;
  }

  /** Chunk ids, best first. */
  matchText(ftsQuery: string, limit: number, filter: ChunkFilter): number[] {
    // The "+" makes SQLite search once and filter later, instead of searching again for every chunk of the filter.
    return this.db.prepare(`SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH @ftsQuery
      AND +rowid IN (SELECT id FROM chunks WHERE ${FILTER}) ORDER BY rank LIMIT @limit`)
      .pluck().all({ ftsQuery, limit, ...filterValues(filter) }) as number[];
  }

  /** Chunk ids, best first. */
  matchVector(vector: number[], limit: number, filter: ChunkFilter): number[] {
    return this.db.prepare(`SELECT rowid FROM chunks_vec WHERE embedding MATCH @vector AND k = @limit
      AND rowid IN (SELECT id FROM chunks WHERE ${FILTER}) ORDER BY distance`)
      .pluck().all({ vector: new Float32Array(vector), limit, ...filterValues(filter) }) as number[];
  }

  hits(chunkIds: number[]): SearchHit[] {
    const find = this.db.prepare(`SELECT c.citation_id AS citationId, d.path, d.sha256, c.section, c.text, min(b.page) AS page, max(b.ocr) AS ocr,
        min(b.paragraph) AS firstParagraph, max(b.paragraph) AS lastParagraph,
        min(b.first_line) AS firstLine, max(b.last_line) AS lastLine
      FROM chunks c JOIN documents d ON d.id = c.document_id
        JOIN blocks b ON b.document_id = c.document_id AND b.position BETWEEN c.first_block AND c.last_block
      WHERE c.id = ? GROUP BY c.id`);
    return chunkIds.flatMap((id) => {
      const row = find.get(id) as (Record<"page" | "ocr" | "firstParagraph" | "lastParagraph" | "firstLine" | "lastLine", number | null>
        & { citationId: string; path: string; sha256: string; section: string; text: string }) | undefined;
      if (!row) return [];
      return [{
        citationId: row.citationId,
        path: row.path,
        sha256: row.sha256,
        section: JSON.parse(row.section) as string[],
        text: row.text,
        ...(row.page !== null && { page: row.page }),
        ...(row.ocr !== null && { ocr: true as const }),
        ...(row.firstParagraph !== null && { paragraphs: [row.firstParagraph, row.lastParagraph!] as [number, number] }),
        ...(row.firstLine !== null && { lines: [row.firstLine, row.lastLine!] as [number, number] }),
      }];
    });
  }

  citation(id: string): { hit: SearchHit; documentId: number; firstBlock: number; lastBlock: number } | undefined {
    const chunk = this.db.prepare(`SELECT id, document_id AS documentId, first_block AS firstBlock, last_block AS lastBlock
      FROM chunks WHERE citation_id = ? LIMIT 1`).get(id) as
      { id: number; documentId: number; firstBlock: number; lastBlock: number } | undefined;
    if (!chunk) return undefined;
    const { id: chunkId, ...position } = chunk;
    return { hit: this.hits([chunkId])[0]!, ...position };
  }

  /** Where some blocks are in the page of the first one. */
  boxes(documentId: number, first: number, last: number): Box[] {
    return (this.db.prepare(`SELECT bbox FROM blocks WHERE document_id = @documentId AND position BETWEEN @first AND @last
      AND bbox IS NOT NULL AND page = (SELECT page FROM blocks WHERE document_id = @documentId AND position = @first)`)
      .pluck().all({ documentId, first, last }) as string[]).map((box) => JSON.parse(box) as Box);
  }

  blocksText(documentId: number, first: number, last: number): string {
    return (this.db.prepare("SELECT text FROM blocks WHERE document_id = ? AND position BETWEEN ? AND ? ORDER BY position")
      .pluck().all(documentId, first, last) as string[]).join("\n\n");
  }

  /** Reads one document at a time, because the text of all of them may not fit in memory. */
  *documentBlocks(path?: string): Generator<DocumentBlocks> {
    const documents = this.db.prepare(
      "SELECT id, path, sha256 FROM documents WHERE unreadable IS NULL AND (@path IS NULL OR path = @path) ORDER BY path",
    ).all({ path: path ?? null }) as Omit<DocumentBlocks, "blocks">[];
    const blocks = this.db.prepare(
      "SELECT text, page, ocr, bbox, paragraph, first_line AS firstLine FROM blocks WHERE document_id = ? ORDER BY position");
    for (const document of documents) {
      yield { ...document, blocks: blocks.all(document.id) as DocumentBlocks["blocks"] };
    }
  }

  sectionOf(documentId: number, block: number): string[] {
    const section = this.db.prepare("SELECT section FROM chunks WHERE document_id = ? AND ? BETWEEN first_block AND last_block")
      .pluck().get(documentId, block) as string | undefined;
    return section ? JSON.parse(section) : [];
  }

  /** What the search could not see. Missing evidence is not proof that the information does not exist. */
  coverage(): { indexed: number; pending: number; unreadable: number; partial: number } {
    return this.db.prepare(`SELECT
      count(*) FILTER (WHERE unreadable IS NULL) AS indexed,
      count(*) FILTER (WHERE id IN (SELECT document_id FROM chunks WHERE id NOT IN (SELECT rowid FROM chunks_vec))) AS pending,
      count(*) FILTER (WHERE unreadable IS NOT NULL) AS unreadable,
      count(*) FILTER (WHERE empty_pages <> '[]') AS partial
      FROM documents`).get() as ReturnType<Store["coverage"]>;
  }

  close(): void {
    this.db.close();
  }
}
