import { fileState, UserError, type FileState, type Project } from "./project.ts";
import type { History } from "./history.ts";
import { estimateTokens } from "./search.ts";
import type { SearchHit, Store } from "./store.ts";

export interface Source {
  citation: SearchHit;
  file: FileState;
  /** The citation with the text around it. Only the citation when its document has changed. */
  text: string;
  /** Blocks added before and after the citation. */
  context: number;
}

/** Finds a citation and as much of the text around it as requested, within the token limit. */
export async function getSource(
  project: Project, store: Store, history: History | undefined, citationId: string, context: number,
): Promise<Source> {
  const found = store.citation(citationId);
  if (!found) {
    const citation = history?.citation(citationId);
    if (!citation) throw new UserError(`Unknown citation: ${citationId}. Its document may have changed. Search again.`);
    // The index has moved on, so the file differs from the cited version unless it is gone.
    const file = await fileState(project, citation.path, citation.sha256);
    return { citation, file, text: citation.text, context: 0 };
  }
  const { hit, documentId, firstBlock, lastBlock } = found;
  let added = context;
  let text = store.blocksText(documentId, firstBlock - added, lastBlock + added);
  while (added > 0 && estimateTokens(text) > project.retrieval.maxTokens) {
    added--;
    text = store.blocksText(documentId, firstBlock - added, lastBlock + added);
  }
  if (added === 0) text = hit.text;
  return { citation: hit, file: await fileState(project, hit.path, hit.sha256), text, context: added };
}
