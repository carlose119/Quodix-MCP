import type { Project } from "./project.ts";

export interface AgentLink {
  /** Name used in "quodix link <agent>". */
  agent: string;
  /** Undefined when the agent has no entry for this project. */
  problem?: string;
}

/** Agents whose configuration has an entry for this project. "problem" explains an entry that cannot work. */
export function findLinks(_project: Project): AgentLink[] {
  return [];
}

export async function runLink(_args: string[]): Promise<void> {
  throw new Error("Not implemented");
}
