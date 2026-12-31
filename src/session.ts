import { existsSync } from "node:fs";
import { join } from "node:path";
import { openDataDir } from "./data.ts";
import { History } from "./history.ts";
import { download, embedPending, RERANKER } from "./models.ts";
import { CONFIG_FILE, initProject, loadProject, UserError, type Project } from "./project.ts";
import { Store } from "./store.ts";
import { sync, type SyncReport } from "./sync.ts";

/** Runs one sync at a time and remembers how the last one ended. */
export class BackgroundSync {
  private running: Promise<void> | undefined;
  private next: Promise<void> | undefined;
  private report: SyncReport | undefined;
  private error: string | undefined;

  constructor(private readonly project: Project, private readonly store: Store) {}

  start(): Promise<void> {
    return (this.running ??= this.run().finally(() => (this.running = undefined)));
  }

  /** The current run may have scanned the folders before the latest changes, so another one follows it. */
  request(): Promise<void> {
    if (!this.running) return this.start();
    return (this.next ??= this.running.then(() => {
      this.next = undefined;
      return this.start();
    }));
  }

  private async run(): Promise<void> {
    this.error = undefined;
    try {
      this.report = await sync(this.project, this.store);
      await embedPending(this.store);
      if (this.project.retrieval.rerank) await download(RERANKER);
    } catch (error) {
      this.error = (error as Error).message;
      console.error(`Sync failed: ${this.error}`);
    }
  }

  status() {
    const { added, updated, removed, unchanged, failed } = this.report ?? {};
    return {
      status: this.running ? "running" : this.error ? "failed" : "finished",
      error: this.error,
      ...(this.report && {
        added: added!.length, updated: updated!.length, removed: removed!.length, unchanged, failed: failed!.length,
        not_supported: this.report.unsupported.length ? this.report.unsupported.slice(0, 20) : undefined,
      }),
    };
  }

  warnings(): string[] {
    const { status, error, failed } = this.status();
    return [
      ...(status === "running" ? ["The documents are still being indexed, so results may be incomplete."] : []),
      ...(error ? [`The last sync failed, so results may be outdated. ${error}`] : []),
      ...(failed ? [`${failed} files or folders could not be opened, so results may be incomplete.`] : []),
    ];
  }
}

/** The history is optional: a problem with it must not leave the agent without the documents. */
function openHistory(project: Project, dataDir: string): { history?: History; warning?: string } {
  try {
    // Opening it also deletes the entries past the retention period, even when it is turned off.
    if (!project.history.enabled && !History.exists(dataDir)) return {};
    const history = new History(dataDir, project.history.retentionDays);
    if (project.history.enabled) return { history };
    history.close();
    return {};
  } catch (error) {
    console.error(`The history is not available: ${(error as Error).message}`);
    return project.history.enabled ? { warning: "The history of searches is not available." } : {};
  }
}

export interface OpenProject {
  project: Project;
  store: Store;
  history?: History;
  historyWarning?: string;
  background: BackgroundSync;
}

/**
 * The project of one server. The folder is fixed when the server starts, but it may not use Quodix yet:
 * an agent connected to every project starts the server in all of them.
 */
export class Session {
  private current: OpenProject | undefined;

  constructor(private readonly folder: string) {}

  isSetUp(): boolean {
    return existsSync(join(this.folder, CONFIG_FILE));
  }

  /** Opens the project the first time, also when the user has just set it up in a terminal. */
  open(): OpenProject {
    if (this.current) return this.current;
    if (!this.isSetUp()) {
      throw new UserError(`Quodix is not set up in ${this.folder}. If the user wants to use it here, ask which folder has their documents and call kb_setup.`);
    }
    const project = loadProject(this.folder);
    const dataDir = openDataDir(project.root);
    const store = new Store(dataDir);
    const { history, warning: historyWarning } = openHistory(project, dataDir);
    const background = new BackgroundSync(project, store);
    void background.start();
    return (this.current = { project, store, history, historyWarning, background });
  }

  setUp(folders: string[]): OpenProject {
    if (this.isSetUp()) {
      throw new UserError(`Quodix is already set up here. To change its folders, edit ${CONFIG_FILE} and restart the agent.`);
    }
    initProject(this.folder, folders);
    return this.open();
  }

  close(): void {
    this.current?.store.close();
    this.current?.history?.close();
  }
}
