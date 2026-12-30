import { embedQuery } from "./models.ts";
import type { ChunkFilter, SearchHit, Store } from "./store.ts";

export interface SearchOptions extends ChunkFilter {
  topK: number;
  maxTokens: number;
}

export interface SearchResponse {
  results: SearchHit[];
  coverage: ReturnType<Store["coverage"]>;
}

/** Candidates taken from each search before merging them. */
const CANDIDATES = 50;
const RRF_K = 60;

/** Conservative: Spanish text usually has more than three characters per token. */
const estimateTokens = (text: string): number => Math.ceil(text.length / 3);

/** Matches any term. Codes such as "E-4012" are kept together as a phrase. */
function toFtsQuery(query: string): string {
  const terms = query.match(/[\p{L}\p{N}]+(?:[-_.][\p{L}\p{N}]+)*/gu) ?? [];
  return [...new Set(terms)].map((term) => `"${term}"`).join(" OR ");
}

export async function search(store: Store, query: string, options: SearchOptions): Promise<SearchResponse> {
  const ftsQuery = toFtsQuery(query);
  const rankings = [ftsQuery ? store.matchText(ftsQuery, CANDIDATES, options) : []];
  // Without vectors, text search still works and the model is not needed.
  if (store.hasVectors()) rankings.push(store.matchVector(await embedQuery(query), CANDIDATES, options));

  // Reciprocal Rank Fusion
  const scores = new Map<number, number>();
  for (const ids of rankings) {
    ids.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (RRF_K + rank + 1)));
  }
  const best = [...scores].sort((a, b) => b[1] - a[1]).slice(0, options.topK).map(([id]) => id);

  const results: SearchHit[] = [];
  let tokens = 0;
  for (const hit of store.hits(best)) {
    tokens += estimateTokens(hit.text);
    if (tokens > options.maxTokens) break;
    results.push(hit);
  }
  return { results, coverage: store.coverage() };
}
