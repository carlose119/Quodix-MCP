import { mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { Chunk } from "./chunk.ts";
import type { Block, UnreadableReason } from "./parse.ts";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    sha256 TEXT NOT NULL,
    unreadable TEXT
  );
  CREATE TABLE IF NOT EXISTS blocks (
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    kind TEXT NOT NULL,
    page INTEGER,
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
    text TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS chunks_document ON chunks(document_id);
  CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(context, text, tokenize = 'unicode61 remove_diacritics 2');
  CREATE TRIGGER IF NOT EXISTS chunks_fts_delete AFTER DELETE ON chunks BEGIN
    DELETE FROM chunks_fts WHERE rowid = old.id;
  END;
`;

export interface StoredDocument {
  path: string;
  sha256: string;
  unreadable: UnreadableReason | null;
}

export type DocumentContent = { blocks: Block[]; chunks: Chunk[] } | { unreadable: UnreadableReason };

export class Store {
  readonly db: Database.Database;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.db = new Database(join(dataDir, "index.db"));
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    // Overwrites deleted text, which would otherwise stay in the file.
    this.db.pragma("secure_delete = ON");
    this.db.exec(SCHEMA);
    this.db.exec("INSERT INTO chunks_fts (chunks_fts, rank) VALUES ('secure-delete', 1)");
  }

  documents(): StoredDocument[] {
    return this.db.prepare("SELECT path, sha256, unreadable FROM documents ORDER BY path").all() as StoredDocument[];
  }

  /** Replaces a document in one transaction, so readers see the old version or the new one. */
  replaceDocument(path: string, sha256: string, content: DocumentContent): void {
    this.db.transaction(() => {
      this.removeDocument(path);
      const unreadable = "unreadable" in content ? content.unreadable : null;
      const id = this.db.prepare("INSERT INTO documents (path, sha256, unreadable) VALUES (?, ?, ?)")
        .run(path, sha256, unreadable).lastInsertRowid;
      if ("unreadable" in content) return;

      const addBlock = this.db.prepare(`INSERT INTO blocks
        (document_id, position, kind, page, bbox, paragraph, first_line, last_line, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      content.blocks.forEach((block, position) => addBlock.run(
        id, position, block.kind, block.page ?? null, block.bbox ? JSON.stringify(block.bbox) : null,
        block.paragraph ?? null, block.lines?.[0] ?? null, block.lines?.[1] ?? null, block.text,
      ));

      const addChunk = this.db.prepare(
        "INSERT INTO chunks (document_id, section, first_block, last_block, text) VALUES (?, ?, ?, ?, ?)");
      const addText = this.db.prepare("INSERT INTO chunks_fts (rowid, context, text) VALUES (?, ?, ?)");
      for (const chunk of content.chunks) {
        const chunkId = addChunk.run(id, JSON.stringify(chunk.section), chunk.firstBlock, chunk.lastBlock, chunk.text).lastInsertRowid;
        addText.run(chunkId, `${path} ${chunk.section.join(" ")}`, chunk.text);
      }
    }).immediate();
  }

  removeDocument(path: string): void {
    this.db.prepare("DELETE FROM documents WHERE path = ?").run(path);
  }

  close(): void {
    this.db.close();
  }
}
